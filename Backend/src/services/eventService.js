import { randomUUID } from "node:crypto";
import { httpError } from "./authService.js";

const VALID_CATEGORIES = ["music", "food", "wellness", "community", "learning", "general"];

export function formatEventRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    organizerId: row.organizer_id,
    organizerName: row.organizer_name ?? undefined,
    title: row.title,
    description: row.description,
    category: row.category,
    venue: row.venue,
    city: row.city,
    startsAt: row.starts_at,
    priceCents: row.price_cents,
    capacity: row.capacity,
    sold: row.sold,
    seatsLeft: Math.max(0, row.capacity - row.sold),
    status: row.status,
    createdAt: row.created_at,
    isCancelled: Boolean(row.cancelled_at),
    cancellationMessage: row.cancellation_message ?? null,
    cancelledAt: row.cancelled_at ?? null,
  };
}

function requireText(value, field, minLength = 2) {
  const clean = String(value ?? "").trim().replace(/\s+/g, " ");
  if (clean.length < minLength) {
    throw httpError(400, `${field} must be at least ${minLength} characters.`);
  }
  return clean;
}

function requireWholeNumber(value, field, min) {
  if (!Number.isInteger(value) || value < min) {
    throw httpError(400, `${field} must be a whole number of at least ${min}.`);
  }
  return value;
}

function requireDate(value, field) {
  const parsed = new Date(value);
  if (value === undefined || value === null || value === "" || Number.isNaN(parsed.getTime())) {
    throw httpError(400, `${field} must be a valid date.`);
  }
  if (parsed.getTime() <= Date.now()) {
    throw httpError(400, `${field} must be in the future.`);
  }
  return parsed.toISOString();
}

export function listEvents(db, { q = "", category = "", organizerId = "" } = {}) {
  const rows = db.prepare(`
    SELECT events.*, users.name AS organizer_name
    FROM events
    JOIN users ON users.id = events.organizer_id
    WHERE events.status = 'published'
      AND NOT EXISTS (SELECT 1 FROM event_cancellations WHERE event_id = events.id)
    ORDER BY events.starts_at ASC, events.created_at DESC
  `).all();

  const needle = String(q || "").trim().toLowerCase();
  const wantedCategory = String(category || "").trim().toLowerCase();

  return rows
    .filter((row) => {
      if (organizerId && row.organizer_id !== organizerId) return false;
      if (wantedCategory && wantedCategory !== "all" && row.category.toLowerCase() !== wantedCategory) return false;
      if (needle) {
        const hay = `${row.title} ${row.venue} ${row.city} ${row.description}`.toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    })
    .map(formatEventRow);
}

export function getEventById(db, eventId) {
  const row = db.prepare(`
    SELECT events.*, users.name AS organizer_name
    FROM events
    JOIN users ON users.id = events.organizer_id
    WHERE events.id = ? AND events.status = 'published'
      AND NOT EXISTS (SELECT 1 FROM event_cancellations WHERE event_id = events.id)
  `).get(eventId);
  if (!row) throw httpError(404, "Event not found.");
  return formatEventRow(row);
}

export function createEvent(db, user, input) {
  if (!user || user.role !== "organizer") {
    throw httpError(403, "Only organizer accounts can create events.");
  }
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw httpError(400, "Request body must be a JSON object.");
  }

  const title = requireText(input.title, "Title");
  const venue = requireText(input.venue, "Venue");
  const city = requireText(input.city, "City");
  const startsAt = requireDate(input.startsAt, "Start date");
  const priceCents = requireWholeNumber(input.priceCents, "Price (in kobo/cents)", 0);
  const capacity = requireWholeNumber(input.capacity, "Capacity", 1);
  const description = String(input.description ?? "").trim();
  const rawCategory = String(input.category ?? "general").trim().toLowerCase() || "general";
  const category = VALID_CATEGORIES.includes(rawCategory) ? rawCategory : "general";
  const status = input.status === "draft" ? "draft" : "published";

  const id = randomUUID();
  const createdAt = new Date().toISOString();

  db.prepare(`
    INSERT INTO events (id, organizer_id, title, description, category, venue, city, starts_at, price_cents, capacity, sold, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
  `).run(id, user.id, title, description, category, venue, city, startsAt, priceCents, capacity, status, createdAt);

  const saved = db.prepare(`
    SELECT events.*, users.name AS organizer_name
    FROM events
    JOIN users ON users.id = events.organizer_id
    WHERE events.id = ?
  `).get(id);

  return { event: formatEventRow(saved) };
}

export function cancelEvent(db, user, eventId, message = "") {
  if (!user || user.role !== "organizer") {
    throw httpError(403, "Only organizer accounts can cancel events.");
  }

  const normalizedId = String(eventId || "").trim();
  if (!normalizedId) throw httpError(400, "Event id is required.");

  const event = db.prepare(`
    SELECT events.*, users.name AS organizer_name,
           event_cancellations.message AS cancellation_message,
           event_cancellations.cancelled_at
    FROM events
    JOIN users ON users.id = events.organizer_id
    LEFT JOIN event_cancellations ON event_cancellations.event_id = events.id
    WHERE events.id = ?
  `).get(normalizedId);
  if (!event) throw httpError(404, "Event not found.");
  if (event.organizer_id !== user.id) throw httpError(403, "You can only cancel your own events.");
  if (event.cancelled_at) throw httpError(409, "This event has already been cancelled.");

  const cleanMessage = String(message || "Event cancelled by the organizer. Paid tickets have been refunded.")
    .trim()
    .replace(/\s+/g, " ")
    .slice(0, 240);
  const now = new Date().toISOString();
  const paidBookings = db.prepare(`
    SELECT id, user_id, event_id, quantity, total_cents
    FROM bookings
    WHERE event_id = ? AND status = 'paid'
  `).all(normalizedId);

  db.exec("BEGIN IMMEDIATE;");
  try {
    db.prepare(`
      INSERT INTO event_cancellations (event_id, organizer_id, message, cancelled_at)
      VALUES (?, ?, ?, ?)
    `).run(normalizedId, user.id, cleanMessage, now);

    const insertRefund = db.prepare(`
      INSERT INTO refunds (id, booking_id, user_id, event_id, quantity, amount_cents, reason, status, created_at, completed_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'completed', ?, ?)
    `);
    for (const booking of paidBookings) {
      insertRefund.run(randomUUID(), booking.id, booking.user_id, booking.event_id, booking.quantity, booking.total_cents, `Event cancelled: ${cleanMessage}`, now, now);
      db.prepare("UPDATE bookings SET status = 'refunded' WHERE id = ? AND status = 'paid'").run(booking.id);
      db.prepare("UPDATE tickets SET status = 'cancelled' WHERE booking_id = ? AND status IN ('valid', 'checked_in')").run(booking.id);
    }

    db.prepare(`
      UPDATE waitlist_entries
      SET status = 'cancelled', offered_at = NULL, offered_until = NULL
      WHERE event_id = ? AND status IN ('waiting', 'offered')
    `).run(normalizedId);
    db.prepare("UPDATE events SET sold = 0 WHERE id = ?").run(normalizedId);
    db.exec("COMMIT;");
  } catch (error) {
    try { db.exec("ROLLBACK;"); } catch {}
    throw error;
  }

  const saved = db.prepare(`
    SELECT events.*, users.name AS organizer_name,
           event_cancellations.message AS cancellation_message,
           event_cancellations.cancelled_at
    FROM events
    JOIN users ON users.id = events.organizer_id
    JOIN event_cancellations ON event_cancellations.event_id = events.id
    WHERE events.id = ?
  `).get(normalizedId);
  return {
    event: formatEventRow(saved),
    message: cleanMessage,
    refundedBookings: paidBookings.length,
    refundedAmountCents: paidBookings.reduce((sum, booking) => sum + booking.total_cents, 0),
  };
}
