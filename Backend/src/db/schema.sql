PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id            TEXT PRIMARY KEY,
  name          TEXT NOT NULL CHECK (length(trim(name)) >= 2),
  email         TEXT NOT NULL UNIQUE COLLATE NOCASE,
  role          TEXT NOT NULL DEFAULT 'attendee' CHECK (role IN ('attendee', 'organizer', 'staff')),
  password_hash TEXT NOT NULL,
  created_at    TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token      TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS events (
  id           TEXT PRIMARY KEY,
  organizer_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title        TEXT NOT NULL CHECK (length(trim(title)) >= 2),
  description  TEXT NOT NULL DEFAULT '',
  category     TEXT NOT NULL DEFAULT 'general',
  venue        TEXT NOT NULL CHECK (length(trim(venue)) >= 2),
  city         TEXT NOT NULL CHECK (length(trim(city)) >= 2),
  starts_at    TEXT NOT NULL,
  price_cents  INTEGER NOT NULL CHECK (typeof(price_cents) = 'integer' AND price_cents >= 0),
  capacity     INTEGER NOT NULL CHECK (typeof(capacity) = 'integer' AND capacity >= 1),
  sold         INTEGER NOT NULL DEFAULT 0 CHECK (typeof(sold) = 'integer' AND sold >= 0 AND sold <= capacity),
  status       TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('draft', 'published')),
  created_at   TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS event_cancellations (
  event_id     TEXT PRIMARY KEY REFERENCES events(id) ON DELETE CASCADE,
  organizer_id TEXT NOT NULL REFERENCES users(id),
  message      TEXT NOT NULL,
  cancelled_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS bookings (
  id                TEXT PRIMARY KEY,
  reference         TEXT NOT NULL UNIQUE,
  user_id           TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  event_id          TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  quantity          INTEGER NOT NULL CHECK (typeof(quantity) = 'integer' AND quantity BETWEEN 1 AND 10),
  unit_price_cents  INTEGER NOT NULL CHECK (typeof(unit_price_cents) = 'integer' AND unit_price_cents >= 0),
  service_fee_cents INTEGER NOT NULL DEFAULT 0 CHECK (typeof(service_fee_cents) = 'integer' AND service_fee_cents >= 0),
  total_cents       INTEGER NOT NULL CHECK (typeof(total_cents) = 'integer' AND total_cents >= 0),
  payment_method    TEXT NOT NULL DEFAULT 'card' CHECK (payment_method IN ('card', 'ussd', 'bank')),
  status            TEXT NOT NULL DEFAULT 'paid' CHECK (status IN ('pending', 'paid', 'cancelled', 'refunded')),
  created_at        TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS tickets (
  id            TEXT PRIMARY KEY,
  booking_id    TEXT NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  event_id      TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  user_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  ticket_code   TEXT NOT NULL UNIQUE,
  holder_name   TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'valid' CHECK (status IN ('valid', 'checked_in', 'cancelled')),
  created_at    TEXT NOT NULL,
  checked_in_at TEXT
);

CREATE TABLE IF NOT EXISTS check_ins (
  id            TEXT PRIMARY KEY,
  ticket_id     TEXT NOT NULL UNIQUE REFERENCES tickets(id) ON DELETE CASCADE,
  event_id      TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  staff_user_id TEXT NOT NULL REFERENCES users(id),
  checked_in_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS refunds (
  id            TEXT PRIMARY KEY,
  booking_id    TEXT NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  user_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  event_id      TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  quantity      INTEGER NOT NULL CHECK (typeof(quantity) = 'integer' AND quantity >= 1),
  amount_cents  INTEGER NOT NULL CHECK (typeof(amount_cents) = 'integer' AND amount_cents >= 0),
  reason        TEXT NOT NULL DEFAULT '',
  status        TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('requested', 'completed', 'rejected')),
  created_at    TEXT NOT NULL,
  completed_at  TEXT
);

CREATE TABLE IF NOT EXISTS waitlist_entries (
  id              TEXT PRIMARY KEY,
  event_id        TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  user_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  quantity        INTEGER NOT NULL CHECK (typeof(quantity) = 'integer' AND quantity BETWEEN 1 AND 10),
  status          TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'offered', 'claimed', 'cancelled', 'expired')),
  created_at      TEXT NOT NULL,
  offered_at      TEXT,
  offered_until   TEXT,
  claimed_at      TEXT
);

CREATE INDEX IF NOT EXISTS sessions_user_id ON sessions(user_id);
CREATE INDEX IF NOT EXISTS sessions_expires_at ON sessions(expires_at);
CREATE INDEX IF NOT EXISTS events_organizer_id ON events(organizer_id);
CREATE INDEX IF NOT EXISTS events_status_starts_at ON events(status, starts_at);
CREATE INDEX IF NOT EXISTS event_cancellations_organizer_id ON event_cancellations(organizer_id);
CREATE INDEX IF NOT EXISTS bookings_user_id ON bookings(user_id);
CREATE INDEX IF NOT EXISTS bookings_event_id ON bookings(event_id);
CREATE INDEX IF NOT EXISTS tickets_booking_id ON tickets(booking_id);
CREATE INDEX IF NOT EXISTS tickets_user_id ON tickets(user_id);
CREATE INDEX IF NOT EXISTS tickets_event_id ON tickets(event_id);
CREATE INDEX IF NOT EXISTS check_ins_event_id ON check_ins(event_id);
CREATE INDEX IF NOT EXISTS refunds_booking_id ON refunds(booking_id);
CREATE INDEX IF NOT EXISTS refunds_event_id ON refunds(event_id);
CREATE INDEX IF NOT EXISTS waitlist_event_status ON waitlist_entries(event_id, status, created_at);
CREATE INDEX IF NOT EXISTS waitlist_user_id ON waitlist_entries(user_id);
CREATE UNIQUE INDEX IF NOT EXISTS waitlist_active_user_event
  ON waitlist_entries(event_id, user_id)
  WHERE status IN ('waiting', 'offered');
