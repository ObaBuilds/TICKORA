import { httpError } from "./authService.js";
import { formatEventRow } from "./eventService.js";
import { expireOffers, promoteWaitlist } from "./waitlistService.js";

export function getAttendeeDashboard(db, user) {
  if (!user || user.role !== "attendee") {
    throw httpError(403, "Only attendee accounts can view the attendee dashboard.");
  }

  const nowIso = new Date().toISOString();

  // Keep 24-hour offers accurate even if the attendee only opens the dashboard.
  const attendeeEventIds = db.prepare("SELECT DISTINCT event_id FROM waitlist_entries WHERE user_id = ?").all(user.id);
  for (const row of attendeeEventIds) {
    expireOffers(db, row.event_id);
    promoteWaitlist(db, row.event_id);
  }

  const bookingRows = db.prepare(`
    SELECT bookings.*, events.title AS event_title, events.venue AS event_venue,
           events.city AS event_city, events.starts_at AS event_starts_at,
           event_cancellations.message AS cancellation_message,
           event_cancellations.cancelled_at
    FROM bookings
    JOIN events ON events.id = bookings.event_id
    LEFT JOIN event_cancellations ON event_cancellations.event_id = events.id
    WHERE bookings.user_id = ?
    ORDER BY bookings.created_at DESC
  `).all(user.id);

  const ticketRows = db.prepare(`
    SELECT tickets.*, bookings.reference AS booking_reference,
           bookings.total_cents AS booking_total_cents,
           events.title AS event_title, events.venue AS event_venue,
           events.city AS event_city, events.starts_at AS event_starts_at
    FROM tickets
    JOIN bookings ON bookings.id = tickets.booking_id
    JOIN events ON events.id = tickets.event_id
    WHERE tickets.user_id = ?
    ORDER BY events.starts_at ASC, tickets.created_at DESC
  `).all(user.id);

  const waitlistRows = db.prepare(`
    SELECT waitlist_entries.*, events.title AS event_title, events.venue AS event_venue,
           events.city AS event_city, events.starts_at AS event_starts_at
    FROM waitlist_entries
    JOIN events ON events.id = waitlist_entries.event_id
    WHERE waitlist_entries.user_id = ?
    ORDER BY waitlist_entries.created_at DESC
  `).all(user.id);

  const paidBookings = bookingRows.filter((b) => b.status === "paid");
  const upcomingEventIds = new Set(
    paidBookings.filter((b) => b.event_starts_at >= nowIso).map((b) => b.event_id),
  );
  const totalSpentCents = paidBookings.reduce((sum, b) => sum + b.total_cents, 0);
  const checkedInCount = ticketRows.filter((t) => t.status === "checked_in").length;

  const ticketsByBooking = new Map();
  for (const t of ticketRows) {
    if (!ticketsByBooking.has(t.booking_id)) ticketsByBooking.set(t.booking_id, []);
    ticketsByBooking.get(t.booking_id).push({
      id: t.id,
      ticketCode: t.ticket_code,
      status: t.status,
      checkedInAt: t.checked_in_at ?? null,
    });
  }

  const upcomingTicket =
    ticketRows.find((t) => t.event_starts_at >= nowIso && t.status !== "cancelled") ||
    null;

  return {
    user,
    stats: {
      upcomingEventsCount: upcomingEventIds.size,
      totalBookings: bookingRows.length,
      purchasedTickets: ticketRows.length,
      totalSpentCents,
      checkedInCount,
    },
    upcomingBooking: upcomingTicket
      ? {
          ticketId: upcomingTicket.id,
          ticketCode: upcomingTicket.ticket_code,
          ticketStatus: upcomingTicket.status,
          bookingReference: upcomingTicket.booking_reference,
          eventId: upcomingTicket.event_id,
          eventTitle: upcomingTicket.event_title,
          venue: upcomingTicket.event_venue,
          city: upcomingTicket.event_city,
          startsAt: upcomingTicket.event_starts_at,
        }
      : null,
    recentBookings: bookingRows.slice(0, 10).map((b) => {
      const bookingTickets = ticketsByBooking.get(b.id) || [];
      return {
        id: b.id,
        reference: b.reference,
        quantity: b.quantity,
        totalCents: b.total_cents,
        status: b.status,
        createdAt: b.created_at,
        eventCancellation: b.cancelled_at
          ? { message: b.cancellation_message, cancelledAt: b.cancelled_at }
          : null,
        event: {
          id: b.event_id,
          title: b.event_title,
          venue: b.event_venue,
          city: b.event_city,
          startsAt: b.event_starts_at,
        },
        primaryTicketId: bookingTickets[0]?.id ?? null,
        tickets: bookingTickets,
      };
    }),
    tickets: ticketRows.map((t) => ({
      id: t.id,
      bookingId: t.booking_id,
      bookingReference: t.booking_reference,
      ticketCode: t.ticket_code,
      holderName: t.holder_name,
      status: t.status,
      checkedInAt: t.checked_in_at ?? null,
      createdAt: t.created_at,
      event: {
        id: t.event_id,
        title: t.event_title,
        venue: t.event_venue,
        city: t.event_city,
        startsAt: t.event_starts_at,
      },
    })),
    waitlist: waitlistRows.map((entry) => ({
      id: entry.id,
      eventId: entry.event_id,
      quantity: entry.quantity,
      status: entry.status,
      createdAt: entry.created_at,
      offeredAt: entry.offered_at ?? null,
      offeredUntil: entry.offered_until ?? null,
      claimedAt: entry.claimed_at ?? null,
      event: {
        id: entry.event_id,
        title: entry.event_title,
        venue: entry.event_venue,
        city: entry.event_city,
        startsAt: entry.event_starts_at,
      },
    })),
  };
}

export function getOrganizerDashboard(db, user) {
  if (!user || user.role !== "organizer") {
    throw httpError(403, "Only organizer accounts can view the organizer dashboard.");
  }

  const eventRows = db.prepare(`
    SELECT events.*, users.name AS organizer_name,
           event_cancellations.message AS cancellation_message,
           event_cancellations.cancelled_at
    FROM events
    JOIN users ON users.id = events.organizer_id
    LEFT JOIN event_cancellations ON event_cancellations.event_id = events.id
    WHERE events.organizer_id = ?
    ORDER BY events.starts_at ASC, events.created_at DESC
  `).all(user.id);

  const bookingRows = db.prepare(`
    SELECT bookings.*, events.title AS event_title,
           event_cancellations.message AS cancellation_message,
           event_cancellations.cancelled_at,
           users.name AS buyer_name, users.email AS buyer_email
    FROM bookings
    JOIN events ON events.id = bookings.event_id
    LEFT JOIN event_cancellations ON event_cancellations.event_id = events.id
    JOIN users ON users.id = bookings.user_id
    WHERE events.organizer_id = ?
    ORDER BY bookings.created_at DESC
  `).all(user.id);

  const checkInCounts = db.prepare(`
    SELECT event_id, COUNT(*) AS count
    FROM check_ins
    WHERE event_id IN (SELECT id FROM events WHERE organizer_id = ?)
    GROUP BY event_id
  `).all(user.id);
  const checkInByEvent = new Map(checkInCounts.map((row) => [row.event_id, row.count]));

  const revenueByEvent = new Map();
  const attendeesByEvent = new Map();
  const bookingCountByEvent = new Map();
  const allAttendeeIds = new Set();

  for (const b of bookingRows) {
    if (b.status === "paid") {
      revenueByEvent.set(b.event_id, (revenueByEvent.get(b.event_id) || 0) + b.total_cents);
      if (!attendeesByEvent.has(b.event_id)) attendeesByEvent.set(b.event_id, new Set());
      attendeesByEvent.get(b.event_id).add(b.user_id);
      allAttendeeIds.add(b.user_id);
    }
    bookingCountByEvent.set(b.event_id, (bookingCountByEvent.get(b.event_id) || 0) + 1);
  }

  const events = eventRows.map((row) => ({
    ...formatEventRow(row),
    revenueCents: revenueByEvent.get(row.id) || 0,
    bookingCount: bookingCountByEvent.get(row.id) || 0,
    attendeeCount: attendeesByEvent.get(row.id)?.size || 0,
    checkedInCount: checkInByEvent.get(row.id) || 0,
  }));

  const ticketsSold = events.reduce((sum, e) => sum + e.sold, 0);
  const totalRevenueCents = events.reduce((sum, e) => sum + e.revenueCents, 0);

  // Real last-7-days sales series based on bookings.created_at
  const today = new Date();
  const salesByDay = [];
  for (let offset = 6; offset >= 0; offset -= 1) {
    const day = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - offset));
    const dateKey = day.toISOString().slice(0, 10);
    const label = day.toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" });
    let dayTickets = 0;
    let dayRevenueCents = 0;
    for (const b of bookingRows) {
      if (b.status === "paid" && b.created_at.slice(0, 10) === dateKey) {
        dayTickets += b.quantity;
        dayRevenueCents += b.total_cents;
      }
    }
    salesByDay.push({ date: dateKey, label, tickets: dayTickets, revenueCents: dayRevenueCents });
  }

  return {
    user,
    stats: {
      totalEvents: events.length,
      ticketsSold,
      totalRevenueCents,
      attendeeCount: allAttendeeIds.size,
    },
    events,
    salesByDay,
    recentBookings: bookingRows.slice(0, 10).map((b) => ({
      id: b.id,
      reference: b.reference,
      eventId: b.event_id,
      eventTitle: b.event_title,
      buyerName: b.buyer_name,
      buyerEmail: b.buyer_email,
      quantity: b.quantity,
      totalCents: b.total_cents,
      status: b.status,
      createdAt: b.created_at,
      eventCancellation: b.cancelled_at
        ? { message: b.cancellation_message, cancelledAt: b.cancelled_at }
        : null,
    })),
  };
}

export function getStaffDashboard(db, user, { eventId = "" } = {}) {
  if (!user || user.role !== "staff") {
    throw httpError(403, "Only staff accounts can view the staff dashboard.");
  }

  const eventRows = db.prepare(`
    SELECT events.*, users.name AS organizer_name
    FROM events
    JOIN users ON users.id = events.organizer_id
    WHERE events.status = 'published'
    ORDER BY events.starts_at ASC
  `).all();

  const allTickets = db.prepare(`
    SELECT tickets.*, bookings.reference AS booking_reference,
           events.title AS event_title, events.venue AS event_venue,
           events.city AS event_city, events.starts_at AS event_starts_at,
           check_ins.staff_user_id AS staff_user_id,
           staff_user.name AS staff_name
    FROM tickets
    JOIN bookings ON bookings.id = tickets.booking_id
    JOIN events ON events.id = tickets.event_id
    LEFT JOIN check_ins ON check_ins.ticket_id = tickets.id
    LEFT JOIN users AS staff_user ON staff_user.id = check_ins.staff_user_id
    ORDER BY COALESCE(tickets.checked_in_at, tickets.created_at) DESC
  `).all();

  const selectedEventId = eventId && eventRows.some((e) => e.id === eventId) ? eventId : "";

  const scopedTickets = selectedEventId
    ? allTickets.filter((t) => t.event_id === selectedEventId)
    : allTickets;

  const ticketsAwaiting = scopedTickets
    .filter((t) => t.status === "valid")
    .map((t) => ({
      id: t.id,
      ticketCode: t.ticket_code,
      holderName: t.holder_name,
      bookingReference: t.booking_reference,
      status: t.status,
      createdAt: t.created_at,
      event: {
        id: t.event_id,
        title: t.event_title,
        venue: t.event_venue,
        city: t.event_city,
        startsAt: t.event_starts_at,
      },
    }));

  const ticketsCheckedIn = scopedTickets
    .filter((t) => t.status === "checked_in")
    .map((t) => ({
      id: t.id,
      ticketCode: t.ticket_code,
      holderName: t.holder_name,
      bookingReference: t.booking_reference,
      status: t.status,
      checkedInAt: t.checked_in_at,
      staffName: t.staff_name || null,
      event: {
        id: t.event_id,
        title: t.event_title,
        venue: t.event_venue,
        city: t.event_city,
        startsAt: t.event_starts_at,
      },
    }));

  const events = eventRows.map((e) => {
    const eventTickets = allTickets.filter((t) => t.event_id === e.id);
    const checkedInCount = eventTickets.filter((t) => t.status === "checked_in").length;
    const awaitingCount = eventTickets.filter((t) => t.status === "valid").length;
    return {
      ...formatEventRow(e),
      checkedInCount,
      awaitingCount,
    };
  });

  const selectedEvent = selectedEventId
    ? events.find((e) => e.id === selectedEventId) || null
    : events[0] || null;

  return {
    user,
    selectedEventId,
    selectedEvent,
    events,
    stats: {
      awaitingCheckIn: ticketsAwaiting.length,
      checkedInCount: ticketsCheckedIn.length,
      totalTickets: ticketsAwaiting.length + ticketsCheckedIn.length,
    },
    ticketsAwaiting,
    ticketsCheckedIn,
  };
}
