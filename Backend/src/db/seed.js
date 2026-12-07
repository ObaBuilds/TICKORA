import { randomUUID } from "node:crypto";

const CATALOG_ORGANIZER_ID = "tickora-catalog-organizer";

const CATALOG_EVENTS = [
  {
    title: "Summer Music Festival",
    description: "An open-air day of live music, DJs, and food by the waterfront.",
    category: "music",
    venue: "Muri Okunola Park",
    city: "Lagos",
    startsAt: "2027-01-09T18:00:00.000Z",
    priceCents: 1500000,
    capacity: 500,
  },
  {
    title: "Abuja Jazz Night",
    description: "An intimate evening of contemporary jazz and soulful performances.",
    category: "music",
    venue: "Transcorp Hall",
    city: "Abuja",
    startsAt: "2027-01-23T19:00:00.000Z",
    priceCents: 1200000,
    capacity: 180,
  },
  {
    title: "Lagos Food Carnival",
    description: "Taste the best local chefs, street-food vendors, and creative drinks.",
    category: "food",
    venue: "Eko Convention Centre",
    city: "Lagos",
    startsAt: "2027-02-06T12:00:00.000Z",
    priceCents: 800000,
    capacity: 300,
  },
  {
    title: "Designers Hangout",
    description: "A practical community meetup for designers, builders, and creatives.",
    category: "community",
    venue: "The Workshop Yaba",
    city: "Yaba",
    startsAt: "2027-02-20T14:00:00.000Z",
    priceCents: 500000,
    capacity: 120,
  },
  {
    title: "Sunset Yoga Flow",
    description: "A relaxed guided yoga session for all experience levels.",
    category: "wellness",
    venue: "Freedom Park",
    city: "Ikeja",
    startsAt: "2027-03-06T16:30:00.000Z",
    priceCents: 700000,
    capacity: 80,
  },
];

export function seedCatalogEvents(db) {
  const existingTitles = new Set(
    db.prepare("SELECT title FROM events WHERE title IN (?, ?, ?, ?, ?)")
      .all(...CATALOG_EVENTS.map((event) => event.title))
      .map((row) => row.title),
  );
  const missingEvents = CATALOG_EVENTS.filter((event) => !existingTitles.has(event.title));
  if (missingEvents.length === 0) return { seeded: false, count: 0 };

  const organizer = db.prepare("SELECT id FROM users WHERE id = ?").get(CATALOG_ORGANIZER_ID);
  if (!organizer) {
    db.prepare(`
      INSERT INTO users (id, name, email, role, password_hash, created_at)
      VALUES (?, ?, ?, 'organizer', ?, ?)
    `).run(
      CATALOG_ORGANIZER_ID,
      "TICKORA Events",
      "catalog@tickora.local",
      "system-catalog-account",
      new Date().toISOString(),
    );
  }

  const insert = db.prepare(`
    INSERT INTO events (
      id, organizer_id, title, description, category, venue, city,
      starts_at, price_cents, capacity, sold, status, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'published', ?)
  `);
  const createdAt = new Date().toISOString();

  for (const event of missingEvents) {
    insert.run(
      randomUUID(),
      CATALOG_ORGANIZER_ID,
      event.title,
      event.description,
      event.category,
      event.venue,
      event.city,
      event.startsAt,
      event.priceCents,
      event.capacity,
      createdAt,
    );
  }

  return { seeded: true, count: missingEvents.length };
}
