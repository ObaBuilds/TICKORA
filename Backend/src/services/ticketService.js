import { randomUUID } from "node:crypto";
import { httpError } from "./authService.js";
import { formatBookingRow, formatTicketRow } from "./bookingService.js";
import { formatEventRow } from "./eventService.js";

function enrichTicket(row) {
  return {
    ...formatTicketRow(row),
    bookingReference: row.booking_reference,
    totalCents: row.booking_total_cents,
    quantity: row.booking_quantity,
    event: {
      id: row.event_id,
      title: row.event_title,
      venue: row.event_venue,
      city: row.event_city,
      startsAt: row.event_starts_at,
    },
  };
}

export function listTickets(db, user, { eventId = "" } = {}) {
  if (!user) throw httpError(401, "Unauthenticated.");

  if (user.role === "attendee") {
    const rows = db.prepare(`
      SELECT tickets.*, bookings.reference AS booking_reference,
             bookings.total_cents AS booking_total_cents, bookings.quantity AS booking_quantity,
             events.title AS event_title, events.venue AS event_venue,
             events.city AS event_city, events.starts_at AS event_starts_at
      FROM tickets
      JOIN bookings ON bookings.id = tickets.booking_id
      JOIN events ON events.id = tickets.event_id
      WHERE tickets.user_id = ?
      ORDER BY tickets.created_at DESC
    `).all(user.id);
    return rows.map(enrichTicket);
  }

  if (user.role === "organizer") {
    const rows = db.prepare(`
      SELECT tickets.*, bookings.reference AS booking_reference,
             bookings.total_cents AS booking_total_cents, bookings.quantity AS booking_quantity,
             events.title AS event_title, events.venue AS event_venue,
             events.city AS event_city, events.starts_at AS event_starts_at
      FROM tickets
      JOIN bookings ON bookings.id = tickets.booking_id
      JOIN events ON events.id = tickets.event_id
      WHERE events.organizer_id = ?
      ORDER BY tickets.created_at DESC
    `).all(user.id);
    return rows.map(enrichTicket);
  }

  if (user.role === "staff") {
    const rows = db.prepare(`
      SELECT tickets.*, bookings.reference AS booking_reference,
             bookings.total_cents AS booking_total_cents, bookings.quantity AS booking_quantity,
             events.title AS event_title, events.venue AS event_venue,
             events.city AS event_city, events.starts_at AS event_starts_at
      FROM tickets
      JOIN bookings ON bookings.id = tickets.booking_id
      JOIN events ON events.id = tickets.event_id
      WHERE (? = '' OR tickets.event_id = ?)
      ORDER BY tickets.created_at DESC
    `).all(eventId, eventId);
    return rows.map(enrichTicket);
  }

  throw httpError(403, "Forbidden.");
}

export function getTicketById(db, user, idOrCode) {
  if (!user) throw httpError(401, "Unauthenticated.");

  const row = db.prepare(`
    SELECT tickets.*, events.organizer_id AS event_organizer_id
    FROM tickets
    JOIN events ON events.id = tickets.event_id
    WHERE tickets.id = ? OR UPPER(tickets.ticket_code) = UPPER(?)
  `).get(idOrCode, idOrCode);

  if (!row) throw httpError(404, "Ticket not found.");

  const isOwner = user.role === "attendee" && row.user_id === user.id;
  const isEventOrganizer = user.role === "organizer" && row.event_organizer_id === user.id;
  const isStaff = user.role === "staff";

  if (!isOwner && !isEventOrganizer && !isStaff) {
    throw httpError(403, "You do not have permission to view this ticket.");
  }

  const eventRow = db.prepare(`
    SELECT events.*, users.name AS organizer_name
    FROM events JOIN users ON users.id = events.organizer_id
    WHERE events.id = ?
  `).get(row.event_id);
  const bookingRow = db.prepare("SELECT * FROM bookings WHERE id = ?").get(row.booking_id);
  const checkInRow = db.prepare(`
    SELECT check_ins.*, users.name AS staff_name
    FROM check_ins
    JOIN users ON users.id = check_ins.staff_user_id
    WHERE check_ins.ticket_id = ?
  `).get(row.id);

  return {
    ticket: formatTicketRow(row),
    event: formatEventRow(eventRow),
    booking: formatBookingRow(bookingRow),
    checkIn: checkInRow
      ? {
          id: checkInRow.id,
          ticketId: checkInRow.ticket_id,
          eventId: checkInRow.event_id,
          staffUserId: checkInRow.staff_user_id,
          staffName: checkInRow.staff_name,
          checkedInAt: checkInRow.checked_in_at,
        }
      : null,
  };
}

export function checkInTicket(db, user, idOrCode) {
  if (!user || user.role !== "staff") {
    throw httpError(403, "Only staff accounts can check in tickets.");
  }
  const lookup = String(idOrCode || "").trim();
  if (!lookup) throw httpError(400, "Ticket ID or code is required.");

  db.exec("BEGIN IMMEDIATE;");
  try {
    const ticketRow = db.prepare(`
      SELECT * FROM tickets
      WHERE id = ? OR UPPER(ticket_code) = UPPER(?)
    `).get(lookup, lookup);

    if (!ticketRow) {
      throw httpError(404, "Invalid ticket. No matching ticket found.");
    }
    if (ticketRow.status === "cancelled") {
      throw httpError(409, "This ticket has been cancelled and cannot be admitted.");
    }

    const now = new Date().toISOString();
    const update = db.prepare(`
      UPDATE tickets
      SET status = 'checked_in', checked_in_at = ?
      WHERE id = ? AND status = 'valid'
    `).run(now, ticketRow.id);

    if (update.changes !== 1) {
      const existingCheckIn = db.prepare("SELECT * FROM check_ins WHERE ticket_id = ?").get(ticketRow.id);
      const when = existingCheckIn?.checked_in_at || ticketRow.checked_in_at || "earlier";
      throw httpError(409, `Duplicate scan: ticket ${ticketRow.ticket_code} was already checked in (${when}).`);
    }

    const checkInId = randomUUID();
    db.prepare(`
      INSERT INTO check_ins (id, ticket_id, event_id, staff_user_id, checked_in_at)
      VALUES (?, ?, ?, ?, ?)
    `).run(checkInId, ticketRow.id, ticketRow.event_id, user.id, now);

    db.exec("COMMIT;");

    const updatedTicket = formatTicketRow(db.prepare("SELECT * FROM tickets WHERE id = ?").get(ticketRow.id));
    const eventRow = db.prepare(`
      SELECT events.*, users.name AS organizer_name
      FROM events JOIN users ON users.id = events.organizer_id
      WHERE events.id = ?
    `).get(ticketRow.event_id);

    return {
      message: `Access Granted — ${updatedTicket.holderName} checked in successfully`,
      ticket: updatedTicket,
      event: formatEventRow(eventRow),
      checkIn: {
        id: checkInId,
        ticketId: updatedTicket.id,
        eventId: updatedTicket.eventId,
        staffUserId: user.id,
        staffName: user.name,
        checkedInAt: now,
      },
    };
  } catch (error) {
    try {
      db.exec("ROLLBACK;");
    } catch {
      // ignore if already rolled back
    }
    throw error;
  }
}
