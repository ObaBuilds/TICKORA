import { mkdirSync, readFileSync } from "node:fs";
import { tmpdir as systemTempDir } from "node:os";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";

const HERE = dirname(fileURLToPath(import.meta.url));
const DEFAULT_PATH = resolve(HERE, "../../data/tickora.sqlite");
const FALLBACK_PATHS = Array.from(new Set([
  process.env.TICKORA_LOCAL_DB_DIR,
  process.env.LOCALAPPDATA,
  process.env.USERPROFILE,
  process.env.HOME,
  process.env.TEMP,
  systemTempDir(),
].filter(Boolean).map((root) => resolve(root, "TICKORA", "tickora.sqlite"))));
const SCHEMA = readFileSync(new URL("./schema.sql", import.meta.url), "utf8");
let activeDatabasePath = DEFAULT_PATH;

function openAt(databasePath) {
  if (databasePath !== ":memory:") {
    mkdirSync(dirname(databasePath), { recursive: true });
  }
  let db;
  try {
    db = new DatabaseSync(databasePath);
    db.exec("PRAGMA foreign_keys = ON;");
    if (databasePath !== ":memory:") {
      // Use SQLite's default rollback journal. WAL sidecar files are unreliable
      // when the project is stored in a synced folder such as OneDrive.
      db.exec("PRAGMA journal_mode = DELETE;");
      db.exec("PRAGMA busy_timeout = 5000;");
    }
    db.exec(SCHEMA);
    if (databasePath !== ":memory:") {
      // Verify that the selected location can accept real writes before returning it.
      db.exec("BEGIN IMMEDIATE;");
      db.exec("CREATE TABLE IF NOT EXISTS __tickora_write_probe (id INTEGER NOT NULL);");
      db.exec("DROP TABLE __tickora_write_probe;");
      db.exec("COMMIT;");
    }

    // Migrate pre-existing users table if it was created before the role column existed.
    const userColumns = db.prepare("PRAGMA table_info(users)").all().map((column) => column.name);
    if (!userColumns.includes("role")) {
      db.exec("ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'attendee' CHECK (role IN ('attendee', 'organizer', 'staff'))");
    }

    activeDatabasePath = databasePath;
    return db;
  } catch (error) {
    db?.close();
    throw error;
  }
}

export function openDatabase(databasePath = process.env.DATABASE_PATH || DEFAULT_PATH) {
  try {
    return openAt(databasePath);
  } catch (error) {
    const canFallback =
      databasePath === DEFAULT_PATH &&
      !process.env.DATABASE_PATH &&
      ["ERR_SQLITE_ERROR", "EPERM", "EACCES", "ENOENT"].includes(error?.code) &&
      (error?.code !== "ERR_SQLITE_ERROR" || /(unable to open database file|attempt to write a readonly database|readonly database)/i.test(error.message || ""));
    if (!canFallback) throw error;

    let lastError = error;
    for (const fallbackPath of FALLBACK_PATHS) {
      if (fallbackPath === databasePath) continue;
      try {
        console.warn(`SQLite project path unavailable; trying local database at ${fallbackPath}`);
        return openAt(fallbackPath);
      } catch (fallbackError) {
        lastError = fallbackError;
      }
    }
    throw lastError;
  }
}

export function getDatabasePath() {
  return activeDatabasePath;
}
