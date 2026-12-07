import { randomUUID } from "node:crypto";
import { httpError } from "./authService.js";
import {
  formatBookingRow,
  formatTicketRow,
  makeReference,
  makeTicketCode,
} from "./bookingService.js";
import { formatEventRow } from "./eventService.js";

const PAYMENT_METHODS = ["card", "ussd", "bank"];
const OFFER_WINDOW_MS = 24 * 60 * 60 * 1000;

export function formatWaitlistRow(row, position = null) {
  if (!row) return null;
  return {
    id: row.id,
    eventId: row.event_id,
    userId: row.user_id,
    quantity: row.quantity,
    status: row.status,
    createdAt: row.created_at,
    offeredAt: row.offered_at ?? null,
    offeredUntil: row.offered_until ?? null,
    claimedAt: row.claimed_at ?? null,
    position,
    event: row.event_title
      ? {
          id: row.event_id,
          title: row.event_title,
          venue: row.event_venue,
          city: row.event_city,
          startsAt: row.event_starts_at,
        }
      : null,
    attendee: row.user_name
      ? { id: row.user_id, name: row.user_name, email: row.user_email }
      : null,
  };
}

function validateQuantity(value) {
  if (!Number.isInteger(value) || value < 1 || value > 10) {
    throw httpError(400, "Quantity must be a whole number between 1 and 10.");
  }
}

function eventWithOrganizer(db, eventId) {
  return db.prepare(`
    SELECT events.*, users.name AS organizer_name
    FROM events JOIN users ON users.id = events.organizer_id
    WHERE events.id = ?
      AND NOT EXISTS (SELECT 1 FROM event_cancellations WHERE event_id = events.id)
  `).get(eventId);
}

function waitlistRowWithDetails(db, id) {
  return db.prepare(`
    SELECT waitlist_entries.*, events.title AS event_title, events.venue AS event_venue,
           events.city AS event_city, events.starts_at AS event_starts_at,
           users.name AS user_name, users.email AS user_email
    FROM waitlist_entries
    JOIN events ON events.id = waitlist_entries.event_id
    JOIN users ON users.id = waitlist_entries.user_id
    WHERE waitlist_entries.id = ?
  `).get(id);
}

function positionForWaitingRow(db, row) {
  if (!row || row.status !== "waiting") return null;
  const result = db.prepare(`
    SELECT COUNT(*) AS position
    FROM waitlist_entries
    WHERE event_id = ? AND status = 'waiting'
      AND (created_at < ? OR (created_at = ? AND id <= ?))
  `).get(row.event_id, row.created_at, row.created_at, row.id);
  return Number(result?.position || 0) || null;
}

/** Expire reserved offers and release the seats they were holding. */
export function expireOffers(db, eventId = "") {
  const now = new Date().toISOString();
  const rows = db.prepare(`
    SELECT id, event_id, quantity
    FROM waitlist_entries
    WHERE status = 'offered' AND offered_until IS NOT NULL AND offered_until <= ?
      ${eventId ? "AND event_id = ?" : ""}
  `).all(...(eventId ? [now, eventId] : [now]));

  for (const row of rows) {
    const changed = db.prepare(`
      UPDATE waitlist_entries
      SET status = 'expired'
      WHERE id = ? AND status = 'offered'
    `).run(row.id);
    if (changed.changes === 1) {
      db.prepare(`
        UPDATE events
        SET sold = CASE WHEN sold >= ? THEN sold - ? ELSE 0 END
        WHERE id = ?
      `).run(row.quantity, row.quantity, row.event_id);
    }
  }
  return rows.length;
}

/** Reserve newly released seats for the oldest eligible waitlist entries. */
export function promoteWaitlist(db, eventId) {
  expireOffers(db, eventId);
  const event = db.prepare("SELECT id, capacity, sold, status FROM events WHERE id = ?").get(eventId);
  if (!event || event.status !== "published") return [];

  let available = Math.max(0, event.capacity - event.sold);
  if (available <= 0) return [];

  const waiting = db.prepare(`
    SELECT * FROM waitlist_entries
    WHERE event_id = ? AND status = 'waiting'
    ORDER BY created_at ASC, id ASC
  `).all(eventId);
  const now = new Date();
  const promotedIds = [];

  for (const row of waiting) {
    // Keep the queue fair: do not skip the next person when their requested
    // quantity needs more seats than are currently available.
    if (row.quantity > available) break;
    const offeredAt = now.toISOString();
    const offeredUntil = new Date(now.getTime() + OFFER_WINDOW_MS).toISOString();
    const updated = db.prepare(`
      UPDATE waitlist_entries
      SET status = 'offered', offered_at = ?, offered_until = ?
      WHERE id = ? AND status = 'waiting'
    `).run(offeredAt, offeredUntil, row.id);
    if (updated.changes !== 1) continue;

    const reserved = db.prepare(`
      UPDATE events
      SET sold = sold + ?
      WHERE id = ? AND sold + ? <= capacity
    `).run(row.quantity, eventId, row.quantity);
    if (reserved.changes !== 1) {
      db.prepare(`
        UPDATE waitlist_entries
        SET status = 'waiting', offered_at = NULL, offered_until = NULL
        WHERE id = ?
      `).run(row.id);
      continue;
    }
    available -= row.quantity;
    promotedIds.push(row.id);
    if (available <= 0) break;
  }

  return promotedIds.map((id) => formatWaitlistRow(waitlistRowWithDetails(db, id)));
}

function startTransaction(db) {
  db.exec("BEGIN IMMEDIATE;");
}

function rollback(db) {
  try {
    db.exec("ROLLBACK;");
  } catch {
    // The transaction may already have been rolled back by SQLite.
  }
}

export function joinWaitlist(db, user, eventId, quantity = 1) {
  if (!user || user.role !== "attendee") {
    throw httpError(403, "Only attendee accounts can join an event waitlist.");
  }
  const normalizedEventId = String(eventId || "").trim();
  if (!normalizedEventId) throw httpError(400, "eventId is required.");
  validateQuantity(quantity);

  startTransaction(db);
  try {
    const event = eventWithOrganizer(db, normalizedEventId);
    if (!event || event.status !== "published") {
      throw httpError(404, "Event not found or not available.");
    }

    expireOffers(db, normalizedEventId);
    promoteWaitlist(db, normalizedEventId);
    const latest = db.prepare("SELECT capacity, sold FROM events WHERE id = ?").get(normalizedEventId);
    if (latest && latest.capacity - latest.sold >= quantity) {
      throw httpError(409, "Tickets are available for this event. Book directly instead.");
    }

    const duplicate = db.prepare(`
      SELECT id FROM waitlist_entries
      WHERE event_id = ? AND user_id = ? AND status IN ('waiting', 'offered')
    `).get(normalizedEventId, user.id);
    if (duplicate) throw httpError(409, "You are already on this event's waitlist.");

    const id = randomUUID();
    const createdAt = new Date().toISOString();
    db.prepare(`
      INSERT INTO waitlist_entries (id, event_id, user_id, quantity, status, created_at)
      VALUES (?, ?, ?, ?, 'waiting', ?)
    `).run(id, normalizedEventId, user.id, quantity, createdAt);
    db.exec("COMMIT;");

    const row = waitlistRowWithDetails(db, id);
    return { waitlistEntry: formatWaitlistRow(row, positionForWaitingRow(db, row)) };
  } catch (error) {
    rollback(db);
    throw error;
  }
}

export function listWaitlist(db, user, eventId = "") {
  if (!user) throw httpError(401, "Unauthenticated.");
  if (user.role !== "attendee" && user.role !== "organizer") {
    throw httpError(403, "Only attendees and organizers can view waitlists.");
  }

  const normalizedEventId = String(eventId || "").trim();
  const maintenanceRows = user.role === "attendee"
    ? db.prepare("SELECT DISTINCT event_id FROM waitlist_entries WHERE user_id = ?").all(user.id)
    : db.prepare("SELECT id AS event_id FROM events WHERE organizer_id = ?").all(user.id);
  for (const row of maintenanceRows) {
    if (!normalizedEventId || normalizedEventId === row.event_id) {
      expireOffers(db, row.event_id);
      promoteWaitlist(db, row.event_id);
    }
  }
  const params = [];
  const conditions = [];
  if (normalizedEventId) {
    conditions.push("waitlist_entries.event_id = ?");
    params.push(normalizedEventId);
  }
  if (user.role === "attendee") {
    conditions.push("waitlist_entries.user_id = ?");
    params.push(user.id);
  } else {
    conditions.push("events.organizer_id = ?");
    params.push(user.id);
  }

  const rows = db.prepare(`
    SELECT waitlist_entries.*, events.title AS event_title, events.venue AS event_venue,
           events.city AS event_city, events.starts_at AS event_starts_at,
           users.name AS user_name, users.email AS user_email
    FROM waitlist_entries
    JOIN events ON events.id = waitlist_entries.event_id
    JOIN users ON users.id = waitlist_entries.user_id
    WHERE ${conditions.join(" AND ")}
    ORDER BY waitlist_entries.created_at DESC
  `).all(...params);
  return rows.map((row) => formatWaitlistRow(row, positionForWaitingRow(db, row)));
}

function createReservedBooking(db, user, entry, event, paymentMethod) {
  const now = new Date().toISOString();
  const bookingId = randomUUID();
  const reference = makeReference();
  const unitPriceCents = event.price_cents;
  const subtotalCents = unitPriceCents * entry.quantity;
  const serviceFeeCents = subtotalCents > 0 ? Math.round(subtotalCents * 0.05) : 0;
  const totalCents = subtotalCents + serviceFeeCents;

  db.prepare(`
    INSERT INTO bookings (id, reference, user_id, event_id, quantity, unit_price_cents, service_fee_cents, total_cents, payment_method, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'paid', ?)
  `).run(bookingId, reference, user.id, entry.event_id, entry.quantity, unitPriceCents, serviceFeeCents, totalCents, paymentMethod, now);

  const insertTicket = db.prepare(`
    INSERT INTO tickets (id, booking_id, event_id, user_id, ticket_code, holder_name, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, 'valid', ?)
  `);
  const ticketIds = [];
  for (let index = 0; index < entry.quantity; index += 1) {
    const ticketId = randomUUID();
    insertTicket.run(ticketId, bookingId, entry.event_id, user.id, makeTicketCode(), user.name, now);
    ticketIds.push(ticketId);
  }

  const claimed = db.prepare(`
    UPDATE waitlist_entries
    SET status = 'claimed', claimed_at = ?
    WHERE id = ? AND status = 'offered'
  `).run(now, entry.id);
  if (claimed.changes !== 1) throw httpError(409, "This waitlist offer is no longer available.");

  return { bookingId, ticketIds };
}

export function claimWaitlist(db, user, entryId, input = {}) {
  if (!user || user.role !== "attendee") {
    throw httpError(403, "Only attendee accounts can claim a waitlist offer.");
  }
  const normalizedId = String(entryId || "").trim();
  if (!normalizedId) throw httpError(400, "Waitlist entry id is required.");
  const paymentMethod = String(input?.paymentMethod || "card").trim().toLowerCase();
  if (!PAYMENT_METHODS.includes(paymentMethod)) {
    throw httpError(400, `paymentMethod must be one of: ${PAYMENT_METHODS.join(", ")}.`);
  }

  startTransaction(db);
  try {
    const entry = db.prepare("SELECT * FROM waitlist_entries WHERE id = ? AND user_id = ?").get(normalizedId, user.id);
    if (!entry) throw httpError(404, "Waitlist entry not found.");
    if (entry.status !== "offered") throw httpError(409, "This waitlist entry is not currently offered.");

    const now = new Date();
    if (entry.offered_until && new Date(entry.offered_until).getTime() <= now.getTime()) {
      expireOffers(db, entry.event_id);
      promoteWaitlist(db, entry.event_id);
      throw httpError(409, "This waitlist offer has expired. Check your waitlist for a new offer.");
    }

    const event = eventWithOrganizer(db, entry.event_id);
    if (!event || event.status !== "published") throw httpError(404, "Event not found or no longer available.");
    const created = createReservedBooking(db, user, entry, event, paymentMethod);
    db.exec("COMMIT;");

    const booking = formatBookingRow(db.prepare("SELECT * FROM bookings WHERE id = ?").get(created.bookingId));
    const tickets = created.ticketIds.map((id) => formatTicketRow(db.prepare("SELECT * FROM tickets WHERE id = ?").get(id)));
    return {
      booking,
      tickets,
      event: formatEventRow(event),
      waitlistEntry: formatWaitlistRow(waitlistRowWithDetails(db, normalizedId)),
    };
  } catch (error) {
    rollback(db);
    throw error;
  }
}

export function refundBooking(db, user, bookingId, reason = "") {
  if (!user || user.role !== "attendee") {
    throw httpError(403, "Only attendee accounts can request a refund.");
  }
  const normalizedId = String(bookingId || "").trim();
  if (!normalizedId) throw httpError(400, "Booking id is required.");

  startTransaction(db);
  try {
    const booking = db.prepare(`
      SELECT bookings.*, events.title AS event_title,
             events.venue AS event_venue, events.city AS event_city,
             events.starts_at AS event_starts_at, events.organizer_id
      FROM bookings JOIN events ON events.id = bookings.event_id
      WHERE (bookings.id = ? OR bookings.reference = ?) AND bookings.user_id = ?
    `).get(normalizedId, normalizedId, user.id);
    if (!booking) throw httpError(404, "Booking not found.");
    if (booking.status !== "paid") throw httpError(409, "Only paid bookings can be refunded.");

    const checkedIn = db.prepare(`
      SELECT COUNT(*) AS count FROM tickets
      WHERE booking_id = ? AND status = 'checked_in'
    `).get(booking.id);
    if (Number(checkedIn?.count || 0) > 0) throw httpError(409, "A checked-in ticket cannot be refunded.");

    const now = new Date().toISOString();
    const refundId = randomUUID();
    db.prepare(`
      INSERT INTO refunds (id, booking_id, user_id, event_id, quantity, amount_cents, reason, status, created_at, completed_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'completed', ?, ?)
    `).run(refundId, booking.id, user.id, booking.event_id, booking.quantity, booking.total_cents, String(reason || "").trim(), now, now);
    db.prepare("UPDATE bookings SET status = 'refunded' WHERE id = ? AND status = 'paid'").run(booking.id);
    db.prepare("UPDATE tickets SET status = 'cancelled' WHERE booking_id = ? AND status = 'valid'").run(booking.id);
    db.prepare(`
      UPDATE events
      SET sold = CASE WHEN sold >= ? THEN sold - ? ELSE 0 END
      WHERE id = ?
    `).run(booking.quantity, booking.quantity, booking.event_id);

    const promotedWaitlist = promoteWaitlist(db, booking.event_id);
    db.exec("COMMIT;");

    const updatedBooking = formatBookingRow(db.prepare("SELECT * FROM bookings WHERE id = ?").get(booking.id));
    return {
      refund: {
        id: refundId,
        bookingId: booking.id,
        eventId: booking.event_id,
        quantity: booking.quantity,
        amountCents: booking.total_cents,
        reason: String(reason || "").trim(),
        status: "completed",
        createdAt: now,
        completedAt: now,
      },
      booking: updatedBooking,
      promotedWaitlist,
    };
  } catch (error) {
    rollback(db);
    throw error;
  }
}

export function getOrganizerTicketRoom(db, user) {
  if (!user || user.role !== "organizer") {
    throw httpError(403, "Only organizer accounts can view the ticket room.");
  }

  let eventRows = db.prepare("SELECT * FROM events WHERE organizer_id = ? ORDER BY starts_at ASC").all(user.id);
  const eventIds = eventRows.map((event) => event.id);
  for (const eventId of eventIds) {
    expireOffers(db, eventId);
    promoteWaitlist(db, eventId);
  }
  eventRows = db.prepare("SELECT * FROM events WHERE organizer_id = ? ORDER BY starts_at ASC").all(user.id);

  if (eventIds.length === 0) {
    return { stats: { activeWaitlist: 0, offeredTickets: 0, completedRefunds: 0, availableSeats: 0 }, refunds: [], waitlist: [], events: [] };
  }

  const placeholders = eventIds.map(() => "?").join(", ");
  const refunds = db.prepare(`
    SELECT refunds.*, bookings.reference, events.title AS event_title,
           users.name AS user_name, users.email AS user_email
    FROM refunds
    JOIN bookings ON bookings.id = refunds.booking_id
    JOIN events ON events.id = refunds.event_id
    JOIN users ON users.id = refunds.user_id
    WHERE refunds.event_id IN (${placeholders})
    ORDER BY refunds.created_at DESC
  `).all(...eventIds).map((row) => ({
    id: row.id,
    bookingId: row.booking_id,
    reference: row.reference,
    eventId: row.event_id,
    eventTitle: row.event_title,
    attendee: { name: row.user_name, email: row.user_email },
    quantity: row.quantity,
    amountCents: row.amount_cents,
    reason: row.reason,
    status: row.status,
    createdAt: row.created_at,
    completedAt: row.completed_at,
  }));

  const waitlist = db.prepare(`
    SELECT waitlist_entries.*, events.title AS event_title, events.venue AS event_venue,
           events.city AS event_city, events.starts_at AS event_starts_at,
           users.name AS user_name, users.email AS user_email
    FROM waitlist_entries
    JOIN events ON events.id = waitlist_entries.event_id
    JOIN users ON users.id = waitlist_entries.user_id
    WHERE waitlist_entries.event_id IN (${placeholders})
    ORDER BY waitlist_entries.created_at ASC
  `).all(...eventIds).map((row) => formatWaitlistRow(row, positionForWaitingRow(db, row)));

  const events = eventRows.map((event) => ({
    ...formatEventRow(event),
    waitlistCount: waitlist.filter((entry) => entry.eventId === event.id && ["waiting", "offered"].includes(entry.status)).length,
    availableSeats: Math.max(0, event.capacity - event.sold),
  }));
  return {
    stats: {
      activeWaitlist: waitlist.filter((entry) => ["waiting", "offered"].includes(entry.status)).length,
      offeredTickets: waitlist.filter((entry) => entry.status === "offered").reduce((sum, entry) => sum + entry.quantity, 0),
      completedRefunds: refunds.filter((refund) => refund.status === "completed").length,
      availableSeats: events.reduce((sum, event) => sum + event.availableSeats, 0),
    },
    refunds,
    waitlist,
    events,
  };
}
