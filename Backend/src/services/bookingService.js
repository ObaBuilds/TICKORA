import { randomBytes, randomUUID } from "node:crypto";
import { httpError } from "./authService.js";
import { formatEventRow } from "./eventService.js";

const PAYMENT_METHODS = ["card", "ussd", "bank"];

export function makeReference() {
  return `BK-${randomBytes(4).toString("hex").toUpperCase()}`;
}

export function makeTicketCode() {
  return `TCK-${randomBytes(5).toString("hex").toUpperCase()}`;
}

export function formatBookingRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    reference: row.reference,
    userId: row.user_id,
    eventId: row.event_id,
    quantity: row.quantity,
    unitPriceCents: row.unit_price_cents,
    serviceFeeCents: row.service_fee_cents,
    totalCents: row.total_cents,
    paymentMethod: row.payment_method,
    status: row.status,
    createdAt: row.created_at,
  };
}

export function formatTicketRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    bookingId: row.booking_id,
    eventId: row.event_id,
    userId: row.user_id,
    ticketCode: row.ticket_code,
    holderName: row.holder_name,
    status: row.status,
    createdAt: row.created_at,
    checkedInAt: row.checked_in_at ?? null,
  };
}

export function createBooking(db, user, input) {
  if (!user || user.role !== "attendee") {
    throw httpError(403, "Only attendee accounts can purchase tickets.");
  }
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw httpError(400, "Request body must be a JSON object.");
  }

  const eventId = String(input.eventId || "").trim();
  const quantity = input.quantity;
  const paymentMethod = String(input.paymentMethod || "card").trim().toLowerCase();

  if (!eventId) throw httpError(400, "eventId is required.");
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 10) {
    throw httpError(400, "Quantity must be a whole number between 1 and 10.");
  }
  if (!PAYMENT_METHODS.includes(paymentMethod)) {
    throw httpError(400, `paymentMethod must be one of: ${PAYMENT_METHODS.join(", ")}.`);
  }

  db.exec("BEGIN IMMEDIATE;");
  try {
  const eventRow = db.prepare(`
    SELECT * FROM events
    WHERE id = ? AND status = 'published'
      AND NOT EXISTS (SELECT 1 FROM event_cancellations WHERE event_id = events.id)
  `).get(eventId);
    if (!eventRow) {
      throw httpError(404, "Event not found or not available for booking.");
    }

    const reserve = db.prepare(`
      UPDATE events
      SET sold = sold + ?
      WHERE id = ? AND status = 'published' AND sold + ? <= capacity
    `).run(quantity, eventId, quantity);

    if (reserve.changes !== 1) {
      const latest = db.prepare("SELECT capacity, sold FROM events WHERE id = ?").get(eventId);
      const left = latest ? Math.max(0, latest.capacity - latest.sold) : 0;
      throw httpError(409, left === 0 ? "This event is sold out." : `Only ${left} ticket(s) remaining.`);
    }

    const unitPriceCents = eventRow.price_cents;
    const subtotalCents = unitPriceCents * quantity;
    const serviceFeeCents = subtotalCents > 0 ? Math.round(subtotalCents * 0.05) : 0;
    const totalCents = subtotalCents + serviceFeeCents;
    const now = new Date().toISOString();

    const bookingId = randomUUID();
    const reference = makeReference();

    db.prepare(`
      INSERT INTO bookings (id, reference, user_id, event_id, quantity, unit_price_cents, service_fee_cents, total_cents, payment_method, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'paid', ?)
    `).run(bookingId, reference, user.id, eventId, quantity, unitPriceCents, serviceFeeCents, totalCents, paymentMethod, now);

    const insertTicket = db.prepare(`
      INSERT INTO tickets (id, booking_id, event_id, user_id, ticket_code, holder_name, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, 'valid', ?)
    `);

    const ticketIds = [];
    for (let i = 0; i < quantity; i += 1) {
      const ticketId = randomUUID();
      insertTicket.run(ticketId, bookingId, eventId, user.id, makeTicketCode(), user.name, now);
      ticketIds.push(ticketId);
    }

    db.exec("COMMIT;");

    const booking = formatBookingRow(db.prepare("SELECT * FROM bookings WHERE id = ?").get(bookingId));
    const tickets = ticketIds.map((id) => formatTicketRow(db.prepare("SELECT * FROM tickets WHERE id = ?").get(id)));
    const updatedEvent = formatEventRow(db.prepare(`
      SELECT events.*, users.name AS organizer_name
      FROM events JOIN users ON users.id = events.organizer_id
      WHERE events.id = ?
    `).get(eventId));

    return { booking, tickets, event: updatedEvent };
  } catch (error) {
    try {
      db.exec("ROLLBACK;");
    } catch {
      // already rolled back or not in transaction
    }
    throw error;
  }
}

export function listBookings(db, user) {
  if (!user) throw httpError(401, "Unauthenticated.");

  if (user.role === "attendee") {
    const rows = db.prepare(`
      SELECT bookings.*, events.title AS event_title, events.venue AS event_venue,
             events.city AS event_city, events.starts_at AS event_starts_at
      FROM bookings
      JOIN events ON events.id = bookings.event_id
      WHERE bookings.user_id = ?
      ORDER BY bookings.created_at DESC
    `).all(user.id);

    const ticketsStmt = db.prepare("SELECT * FROM tickets WHERE booking_id = ? ORDER BY created_at ASC");
    return rows.map((row) => ({
      ...formatBookingRow(row),
      event: {
        id: row.event_id,
        title: row.event_title,
        venue: row.event_venue,
        city: row.event_city,
        startsAt: row.event_starts_at,
      },
      tickets: ticketsStmt.all(row.id).map(formatTicketRow),
    }));
  }

  if (user.role === "organizer") {
    const rows = db.prepare(`
      SELECT bookings.*, events.title AS event_title, events.venue AS event_venue,
             events.city AS event_city, events.starts_at AS event_starts_at,
             users.name AS buyer_name, users.email AS buyer_email
      FROM bookings
      JOIN events ON events.id = bookings.event_id
      JOIN users ON users.id = bookings.user_id
      WHERE events.organizer_id = ?
      ORDER BY bookings.created_at DESC
    `).all(user.id);

    return rows.map((row) => ({
      ...formatBookingRow(row),
      buyer: { name: row.buyer_name, email: row.buyer_email },
      event: {
        id: row.event_id,
        title: row.event_title,
        venue: row.event_venue,
        city: row.event_city,
        startsAt: row.event_starts_at,
      },
    }));
  }

  throw httpError(403, "Only attendees and organizers can view bookings.");
}

export function getBookingById(db, user, bookingId) {
  if (!user) throw httpError(401, "Unauthenticated.");

  const row = db.prepare(`
    SELECT bookings.*, events.organizer_id AS event_organizer_id
    FROM bookings
    JOIN events ON events.id = bookings.event_id
    WHERE bookings.id = ? OR bookings.reference = ?
  `).get(bookingId, bookingId);

  if (!row) throw httpError(404, "Booking not found.");

  const isOwner = user.role === "attendee" && row.user_id === user.id;
  const isEventOrganizer = user.role === "organizer" && row.event_organizer_id === user.id;
  if (!isOwner && !isEventOrganizer) {
    throw httpError(403, "You do not have permission to view this booking.");
  }

  const eventRow = db.prepare(`
    SELECT events.*, users.name AS organizer_name
    FROM events JOIN users ON users.id = events.organizer_id
    WHERE events.id = ?
  `).get(row.event_id);
  const tickets = db.prepare("SELECT * FROM tickets WHERE booking_id = ? ORDER BY created_at ASC").all(row.id).map(formatTicketRow);

  return {
    booking: formatBookingRow(row),
    event: formatEventRow(eventRow),
    tickets,
  };
}
