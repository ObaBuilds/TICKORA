import { randomBytes, randomUUID } from "node:crypto";
import { hashPassword, verifyPassword } from "../lib/password.js";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SESSION_DAYS = 7;
export const ROLES = ["attendee", "organizer", "staff"];

export function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

function publicUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role || "attendee",
    createdAt: user.created_at || user.createdAt,
  };
}

function validateDetails({ name, email, password, role }) {
  const cleanName = String(name || "").trim().replace(/\s+/g, " ");
  const cleanEmail = String(email || "").trim().toLowerCase();
  const cleanRole = role === undefined || role === "" ? "attendee" : String(role).trim().toLowerCase();

  if (cleanName.length < 2) throw httpError(400, "Name must be at least 2 characters.");
  if (!EMAIL_PATTERN.test(cleanEmail)) throw httpError(400, "Enter a valid email address.");
  if (typeof password !== "string" || password.length < 8) {
    throw httpError(400, "Password must be at least 8 characters.");
  }
  if (!ROLES.includes(cleanRole)) {
    throw httpError(400, `Role must be one of: ${ROLES.join(", ")}.`);
  }
  return { name: cleanName, email: cleanEmail, role: cleanRole };
}

function createSession(db, userId) {
  const token = randomBytes(32).toString("hex");
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_DAYS * 24 * 60 * 60 * 1000).toISOString();
  db.prepare("INSERT INTO sessions (token, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)").run(
    token,
    userId,
    expiresAt,
    now.toISOString(),
  );
  return token;
}

export async function register(db, details) {
  const { name, email, role } = validateDetails(details || {});
  const existing = db.prepare("SELECT id FROM users WHERE email = ?").get(email);
  if (existing) throw httpError(409, "That email is already registered.");

  const passwordHash = await hashPassword(details.password);
  const user = {
    id: randomUUID(),
    name,
    email,
    role,
    passwordHash,
    createdAt: new Date().toISOString(),
  };

  db.prepare(
    "INSERT INTO users (id, name, email, role, password_hash, created_at) VALUES (?, ?, ?, ?, ?, ?)",
  ).run(user.id, user.name, user.email, user.role, user.passwordHash, user.createdAt);

  return { user: publicUser(user), token: createSession(db, user.id) };
}

export async function login(db, details) {
  const email = String(details?.email || "").trim().toLowerCase();
  const password = typeof details?.password === "string" ? details.password : "";
  const row = db.prepare("SELECT * FROM users WHERE email = ?").get(email);
  if (!row || !(await verifyPassword(password, row.password_hash))) {
    throw httpError(401, "Wrong email or password.");
  }
  return { user: publicUser(row), token: createSession(db, row.id) };
}

export function getUserFromToken(db, token) {
  if (!token) return null;
  const row = db.prepare(`
    SELECT users.*
    FROM sessions
    JOIN users ON users.id = sessions.user_id
    WHERE sessions.token = ? AND sessions.expires_at > ?
  `).get(token, new Date().toISOString());
  return row ? publicUser(row) : null;
}

export function requireAuth(db, token) {
  const user = getUserFromToken(db, token);
  if (!user) throw httpError(401, "Unauthenticated. Please log in.");
  return user;
}

export function requireRole(db, token, ...roles) {
  const user = requireAuth(db, token);
  if (!roles.includes(user.role)) {
    throw httpError(403, `Only ${roles.join(" or ")} accounts can perform this action.`);
  }
  return user;
}
