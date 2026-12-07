import { afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { openDatabase } from "../src/db/connection.js";
import { createTickoraServer } from "../src/http/server.js";

describe("TICKORA end-to-end API", () => {
  let tempDir;
  let dbPath;
  let db;
  let server;
  let baseUrl;

  beforeEach(async () => {
    tempDir = mkdtempSync(join(tmpdir(), "tickora-test-"));
    dbPath = join(tempDir, "tickora.sqlite");
    db = openDatabase(dbPath);
    server = createTickoraServer(db);
    await new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", resolve);
    });
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  afterEach(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (db?.isOpen) db.close();
    if (tempDir) rmSync(tempDir, { recursive: true, force: true });
  });

  async function api(method, path, { token, body } = {}) {
    const headers = {};
    if (token) headers.authorization = `Bearer ${token}`;
    if (body !== undefined) headers["content-type"] = "application/json";
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: response.status, body: await response.json() };
  }

  it("rejects unauthenticated access to protected routes", async () => {
    for (const [method, path] of [
      ["GET", "/api/auth/me"],
      ["POST", "/api/events"],
      ["POST", "/api/bookings"],
      ["GET", "/api/bookings"],
      ["GET", "/api/tickets"],
      ["GET", "/api/dashboard/attendee"],
      ["GET", "/api/dashboard/organizer"],
      ["GET", "/api/dashboard/staff"],
      ["GET", "/api/waitlist"],
      ["GET", "/api/organizer/ticket-room"],
      ["POST", "/api/events/missing/waitlist"],
      ["POST", "/api/bookings/missing/refund"],
      ["POST", "/api/waitlist/missing/claim"],
      ["POST", "/api/tickets/missing/check-in"],
    ]) {
      const res = await api(method, path, { body: method === "POST" ? {} : undefined });
      assert.equal(res.status, 401, `${method} ${path} should require auth`);
    }
  });

  it("supports real attendee, organizer isolation, ticket viewing, staff check-in, and persistence", async () => {
    // 1. Register an attendee and log in as the attendee
    const regAtt1 = await api("POST", "/api/auth/register", {
      body: { name: "Ada Nwosu", email: "ada@tickora.test", password: "password-123", role: "attendee" },
    });
    assert.equal(regAtt1.status, 201);
    assert.equal(regAtt1.body.user.role, "attendee");

    const loginAtt1 = await api("POST", "/api/auth/login", {
      body: { email: "ada@tickora.test", password: "password-123" },
    });
    assert.equal(loginAtt1.status, 200);
    const att1Token = loginAtt1.body.token;

    const meAtt1 = await api("GET", "/api/auth/me", { token: att1Token });
    assert.equal(meAtt1.status, 200);
    assert.equal(meAtt1.body.user.name, "Ada Nwosu");
    assert.equal(meAtt1.body.user.email, "ada@tickora.test");

    // Empty state for attendee before any bookings
    const emptyAttDash = await api("GET", "/api/dashboard/attendee", { token: att1Token });
    assert.equal(emptyAttDash.status, 200);
    assert.equal(emptyAttDash.body.stats.totalBookings, 0);
    assert.equal(emptyAttDash.body.stats.purchasedTickets, 0);
    assert.deepEqual(emptyAttDash.body.recentBookings, []);

    // Register a second attendee, two organizers, and a staff user
    const regAtt2 = await api("POST", "/api/auth/register", {
      body: { name: "Bola Ade", email: "bola@tickora.test", password: "password-123", role: "attendee" },
    });
    const att2Token = regAtt2.body.token;

    const regOrg1 = await api("POST", "/api/auth/register", {
      body: { name: "Chidi Events", email: "org1@tickora.test", password: "password-123", role: "organizer" },
    });
    const org1Token = regOrg1.body.token;

    const regOrg2 = await api("POST", "/api/auth/register", {
      body: { name: "Dara Shows", email: "org2@tickora.test", password: "password-123", role: "organizer" },
    });
    const org2Token = regOrg2.body.token;

    const regStaff = await api("POST", "/api/auth/register", {
      body: { name: "Emeka Gate", email: "staff@tickora.test", password: "password-123", role: "staff" },
    });
    const staffToken = regStaff.body.token;

    // 2. Organizers create their own events
    const ev1Res = await api("POST", "/api/events", {
      token: org1Token,
      body: {
        title: "Abuja Jazz Night",
        category: "music",
        venue: "Transcorp Hall",
        city: "Abuja",
        startsAt: "2027-05-15T19:00:00.000Z",
        priceCents: 1500000,
        capacity: 50,
      },
    });
    assert.equal(ev1Res.status, 201);
    const event1 = ev1Res.body.event;

    const ev2Res = await api("POST", "/api/events", {
      token: org2Token,
      body: {
        title: "Lagos Food Expo",
        category: "food",
        venue: "Eko Convention",
        city: "Lagos",
        startsAt: "2027-06-20T12:00:00.000Z",
        priceCents: 500000,
        capacity: 100,
      },
    });
    assert.equal(ev2Res.status, 201);
    const event2 = ev2Res.body.event;

    // 3. Attendee purchases 2 tickets for Event 1
    const bookRes = await api("POST", "/api/bookings", {
      token: att1Token,
      body: { eventId: event1.id, quantity: 2, paymentMethod: "card" },
    });
    assert.equal(bookRes.status, 201);
    assert.equal(bookRes.body.booking.quantity, 2);
    assert.equal(bookRes.body.booking.totalCents, 3150000); // 2 * 15,000 NGN + 5% fee
    assert.equal(bookRes.body.tickets.length, 2);

    const [ticket1, ticket2] = bookRes.body.tickets;

    // 4. Confirm booking and tickets appear on Attendee 1's dashboard
    const att1Dash = await api("GET", "/api/dashboard/attendee", { token: att1Token });
    assert.equal(att1Dash.status, 200);
    assert.equal(att1Dash.body.user.name, "Ada Nwosu");
    assert.equal(att1Dash.body.stats.totalBookings, 1);
    assert.equal(att1Dash.body.stats.purchasedTickets, 2);
    assert.equal(att1Dash.body.stats.upcomingEventsCount, 1);
    assert.equal(att1Dash.body.stats.totalSpentCents, 3150000);
    assert.equal(att1Dash.body.recentBookings[0].event.title, "Abuja Jazz Night");

    // 5. Confirm Ticket page endpoint returns saved ticket
    const savedTicketRes = await api("GET", `/api/tickets/${ticket1.id}`, { token: att1Token });
    assert.equal(savedTicketRes.status, 200);
    assert.equal(savedTicketRes.body.ticket.ticketCode, ticket1.ticketCode);
    assert.equal(savedTicketRes.body.ticket.holderName, "Ada Nwosu");
    assert.equal(savedTicketRes.body.event.title, "Abuja Jazz Night");

    // Privacy check: Attendee 2 cannot see Attendee 1's bookings or tickets
    const att2Dash = await api("GET", "/api/dashboard/attendee", { token: att2Token });
    assert.equal(att2Dash.body.stats.totalBookings, 0);
    assert.equal((await api("GET", `/api/tickets/${ticket1.id}`, { token: att2Token })).status, 403);
    assert.equal((await api("GET", `/api/bookings/${bookRes.body.booking.id}`, { token: att2Token })).status, 403);

    // 6-8. Organizer 1 sees only Event 1 & its booking; Organizer 2 sees only Event 2 & 0 bookings
    const org1Dash = await api("GET", "/api/dashboard/organizer", { token: org1Token });
    assert.equal(org1Dash.status, 200);
    assert.equal(org1Dash.body.stats.totalEvents, 1);
    assert.equal(org1Dash.body.stats.ticketsSold, 2);
    assert.equal(org1Dash.body.stats.totalRevenueCents, 3150000);
    assert.equal(org1Dash.body.events[0].title, "Abuja Jazz Night");
    assert.equal(org1Dash.body.recentBookings.length, 1);
    assert.equal(org1Dash.body.recentBookings[0].buyerName, "Ada Nwosu");

    const org2Dash = await api("GET", "/api/dashboard/organizer", { token: org2Token });
    assert.equal(org2Dash.status, 200);
    assert.equal(org2Dash.body.stats.totalEvents, 1);
    assert.equal(org2Dash.body.stats.ticketsSold, 0);
    assert.equal(org2Dash.body.stats.totalRevenueCents, 0);
    assert.equal(org2Dash.body.events[0].title, "Lagos Food Expo");
    assert.equal(org2Dash.body.recentBookings.length, 0);
    assert.equal((await api("GET", `/api/bookings/${bookRes.body.booking.id}`, { token: org2Token })).status, 403);

    // Role checks: attendee cannot create event or check in
    assert.equal(
      (await api("POST", "/api/events", {
        token: att1Token,
        body: { title: "Bad", venue: "X", city: "Y", startsAt: "2027-05-01", priceCents: 0, capacity: 10 },
      })).status,
      403,
    );
    assert.equal((await api("POST", `/api/tickets/${ticket1.id}/check-in`, { token: att1Token })).status, 403);

    // 9. Staff checks in ticket 1 by ticket code
    const staffBefore = await api("GET", "/api/dashboard/staff", { token: staffToken });
    assert.equal(staffBefore.status, 200);
    assert.equal(staffBefore.body.stats.awaitingCheckIn, 2);
    assert.equal(staffBefore.body.stats.checkedInCount, 0);

    const checkInRes = await api("POST", `/api/tickets/${ticket1.ticketCode}/check-in`, { token: staffToken });
    assert.equal(checkInRes.status, 200);
    assert.equal(checkInRes.body.ticket.status, "checked_in");

    // Duplicate check-in is rejected
    const dupRes = await api("POST", `/api/tickets/${ticket1.id}/check-in`, { token: staffToken });
    assert.equal(dupRes.status, 409);

    // Invalid ticket code is rejected
    const badRes = await api("POST", "/api/tickets/TCK-DOESNOTEXIST/check-in", { token: staffToken });
    assert.equal(badRes.status, 404);

    // 10. Confirm check-in status updates on staff & attendee dashboards and ticket endpoint
    const staffAfter = await api("GET", "/api/dashboard/staff", { token: staffToken });
    assert.equal(staffAfter.body.stats.awaitingCheckIn, 1);
    assert.equal(staffAfter.body.stats.checkedInCount, 1);
    assert.equal(staffAfter.body.ticketsCheckedIn[0].id, ticket1.id);

    const ticketAfter = await api("GET", `/api/tickets/${ticket1.id}`, { token: att1Token });
    assert.equal(ticketAfter.body.ticket.status, "checked_in");
    assert.ok(ticketAfter.body.checkIn);

    // Persistence check across DB reopen
    await new Promise((resolve) => server.close(resolve));
    db.close();
    db = openDatabase(dbPath);
    server = createTickoraServer(db);
    await new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", resolve);
    });
    baseUrl = `http://127.0.0.1:${server.address().port}`;

    const persistedDash = await api("GET", "/api/dashboard/attendee", { token: att1Token });
    assert.equal(persistedDash.status, 200);
    assert.equal(persistedDash.body.stats.checkedInCount, 1);
  });

  it("releases refunded tickets, offers them for 24 hours, and exposes the organizer ticket room", async () => {
    const organizer = await api("POST", "/api/auth/register", {
      body: { name: "Room Organizer", email: "room-organizer@tickora.test", password: "password-123", role: "organizer" },
    });
    const attendeeOne = await api("POST", "/api/auth/register", {
      body: { name: "First Buyer", email: "first-buyer@tickora.test", password: "password-123", role: "attendee" },
    });
    const attendeeTwo = await api("POST", "/api/auth/register", {
      body: { name: "Waitlisted Buyer", email: "waitlisted-buyer@tickora.test", password: "password-123", role: "attendee" },
    });

    const eventRes = await api("POST", "/api/events", {
      token: organizer.body.token,
      body: {
        title: "Refund Queue Test",
        category: "community",
        venue: "Test Hall",
        city: "Lagos",
        startsAt: "2027-08-15T18:00:00.000Z",
        priceCents: 100000,
        capacity: 1,
      },
    });
    const event = eventRes.body.event;

    const booking = await api("POST", "/api/bookings", {
      token: attendeeOne.body.token,
      body: { eventId: event.id, quantity: 1, paymentMethod: "card" },
    });
    assert.equal(booking.status, 201);

    const joined = await api("POST", `/api/events/${event.id}/waitlist`, {
      token: attendeeTwo.body.token,
      body: { quantity: 1 },
    });
    assert.equal(joined.status, 201);
    assert.equal(joined.body.waitlistEntry.status, "waiting");

    const refund = await api("POST", `/api/bookings/${booking.body.booking.id}/refund`, {
      token: attendeeOne.body.token,
      body: { reason: "Plans changed" },
    });
    assert.equal(refund.status, 200);
    assert.equal(refund.body.booking.status, "refunded");
    assert.equal(refund.body.promotedWaitlist.length, 1);
    assert.equal(refund.body.promotedWaitlist[0].status, "offered");
    assert.ok(new Date(refund.body.promotedWaitlist[0].offeredUntil).getTime() > Date.now());

    const room = await api("GET", "/api/organizer/ticket-room", { token: organizer.body.token });
    assert.equal(room.status, 200);
    assert.equal(room.body.refunds.length, 1);
    assert.equal(room.body.waitlist.length, 1);
    assert.equal(room.body.waitlist[0].status, "offered");

    const attendeeDash = await api("GET", "/api/dashboard/attendee", { token: attendeeTwo.body.token });
    assert.equal(attendeeDash.body.waitlist[0].status, "offered");

    const claim = await api("POST", `/api/waitlist/${joined.body.waitlistEntry.id}/claim`, {
      token: attendeeTwo.body.token,
      body: { paymentMethod: "card" },
    });
    assert.equal(claim.status, 200);
    assert.equal(claim.body.booking.status, "paid");
    assert.equal(claim.body.waitlistEntry.status, "claimed");
    assert.equal(claim.body.tickets.length, 1);

    const organizerDash = await api("GET", "/api/dashboard/organizer", { token: organizer.body.token });
    assert.equal(organizerDash.body.stats.ticketsSold, 1);
    assert.equal((await api("GET", "/api/organizer/ticket-room", { token: organizer.body.token })).body.stats.activeWaitlist, 0);
  });

  it("lets organizers cancel events, refunds paid attendees, and shows the cancellation message", async () => {
    const organizer = await api("POST", "/api/auth/register", {
      body: { name: "Cancel Organizer", email: "cancel-organizer@tickora.test", password: "password-123", role: "organizer" },
    });
    const attendee = await api("POST", "/api/auth/register", {
      body: { name: "Cancelled Buyer", email: "cancelled-buyer@tickora.test", password: "password-123", role: "attendee" },
    });

    const eventRes = await api("POST", "/api/events", {
      token: organizer.body.token,
      body: {
        title: "Cancelled Concert",
        category: "music",
        venue: "Test Arena",
        city: "Lagos",
        startsAt: "2027-10-15T18:00:00.000Z",
        priceCents: 250000,
        capacity: 20,
      },
    });
    const event = eventRes.body.event;
    const booking = await api("POST", "/api/bookings", {
      token: attendee.body.token,
      body: { eventId: event.id, quantity: 1, paymentMethod: "card" },
    });
    assert.equal(booking.status, 201);

    const cancelled = await api("DELETE", `/api/events/${event.id}`, {
      token: organizer.body.token,
      body: { message: "The venue is unavailable. Your payment has been refunded." },
    });
    assert.equal(cancelled.status, 200);
    assert.equal(cancelled.body.refundedBookings, 1);
    assert.equal(cancelled.body.event.isCancelled, true);

    const publicEvents = await api("GET", "/api/events");
    assert.equal(publicEvents.body.events.some((item) => item.id === event.id), false);

    const attendeeDash = await api("GET", "/api/dashboard/attendee", { token: attendee.body.token });
    assert.equal(attendeeDash.body.recentBookings[0].status, "refunded");
    assert.equal(attendeeDash.body.recentBookings[0].eventCancellation.message, "The venue is unavailable. Your payment has been refunded.");
    assert.equal(attendeeDash.body.tickets[0].status, "cancelled");

    const organizerDash = await api("GET", "/api/dashboard/organizer", { token: organizer.body.token });
    assert.equal(organizerDash.body.events[0].isCancelled, true);
    assert.equal(organizerDash.body.events[0].cancellationMessage, "The venue is unavailable. Your payment has been refunded.");
  });
});
