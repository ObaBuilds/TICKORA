import { createServer } from "node:http";
import { pathToFileURL } from "node:url";
import { getDatabasePath, openDatabase } from "../db/connection.js";
import { seedCatalogEvents } from "../db/seed.js";
import { getUserFromToken, login, register, requireAuth } from "../services/authService.js";
import { cancelEvent, createEvent, getEventById, listEvents } from "../services/eventService.js";
import { createBooking, getBookingById, listBookings } from "../services/bookingService.js";
import { checkInTicket, getTicketById, listTickets } from "../services/ticketService.js";
import { getAttendeeDashboard, getOrganizerDashboard, getStaffDashboard } from "../services/dashboardService.js";
import {
  claimWaitlist,
  getOrganizerTicketRoom,
  joinWaitlist,
  listWaitlist,
  refundBooking,
} from "../services/waitlistService.js";

const PORT = Number(process.env.PORT || 3001);

function corsHeaders(request) {
  const origin = request?.headers?.origin;
  const allowOrigin =
    origin && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)
      ? origin
      : "http://localhost:5173";
  return {
    "access-control-allow-origin": allowOrigin,
    "access-control-allow-headers": "content-type, authorization",
    "access-control-allow-methods": "DELETE, GET, POST, OPTIONS",
  };
}

function sendJson(response, request, status, body) {
  response.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    ...corsHeaders(request),
  });
  response.end(JSON.stringify(body));
}

async function readJson(request) {
  let raw = "";
  for await (const chunk of request) raw += chunk;
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    throw Object.assign(new Error("Request body must be valid JSON."), { status: 400 });
  }
}

function bearerToken(request) {
  const value = request.headers.authorization || "";
  return value.startsWith("Bearer ") ? value.slice(7).trim() : "";
}

function matchPath(pathname, pattern) {
  const pathParts = pathname.split("/").filter(Boolean);
  const patternParts = pattern.split("/").filter(Boolean);
  if (pathParts.length !== patternParts.length) return null;

  const params = {};
  for (let i = 0; i < patternParts.length; i += 1) {
    const expected = patternParts[i];
    const actual = pathParts[i];
    if (expected.startsWith(":")) {
      params[expected.slice(1)] = decodeURIComponent(actual);
    } else if (expected !== actual) {
      return null;
    }
  }
  return params;
}

export function createTickoraServer(db = openDatabase()) {
  return createServer(async (request, response) => {
    if (request.method === "OPTIONS") {
      response.writeHead(204, corsHeaders(request));
      response.end();
      return;
    }

    const url = new URL(request.url, `http://localhost:${PORT}`);
    const pathname = url.pathname;
    const method = request.method || "GET";

    try {
      if (method === "GET" && pathname === "/api/health") {
        sendJson(response, request, 200, { status: "ok", database: "sqlite" });
        return;
      }

      // --- Authentication ---
      if (method === "POST" && pathname === "/api/auth/register") {
        sendJson(response, request, 201, await register(db, await readJson(request)));
        return;
      }

      if (method === "POST" && pathname === "/api/auth/login") {
        sendJson(response, request, 200, await login(db, await readJson(request)));
        return;
      }

      if (method === "GET" && pathname === "/api/auth/me") {
        const user = getUserFromToken(db, bearerToken(request));
        if (!user) {
          sendJson(response, request, 401, { error: "Unauthenticated" });
          return;
        }
        sendJson(response, request, 200, { user });
        return;
      }

      // --- Events ---
      if (method === "GET" && pathname === "/api/events") {
        const events = listEvents(db, {
          q: url.searchParams.get("q") || "",
          category: url.searchParams.get("category") || "",
          organizerId: url.searchParams.get("organizerId") || "",
        });
        sendJson(response, request, 200, { events });
        return;
      }

      const eventParams = matchPath(pathname, "/api/events/:id");
      if (method === "GET" && eventParams) {
        sendJson(response, request, 200, { event: getEventById(db, eventParams.id) });
        return;
      }

      if (method === "POST" && pathname === "/api/events") {
        const user = requireAuth(db, bearerToken(request));
        sendJson(response, request, 201, createEvent(db, user, await readJson(request)));
        return;
      }

      if (method === "DELETE" && eventParams) {
        const user = requireAuth(db, bearerToken(request));
        const body = await readJson(request);
        sendJson(response, request, 200, cancelEvent(db, user, eventParams.id, body.message));
        return;
      }

      // --- Bookings ---
      if (method === "POST" && pathname === "/api/bookings") {
        const user = requireAuth(db, bearerToken(request));
        sendJson(response, request, 201, createBooking(db, user, await readJson(request)));
        return;
      }

      if (method === "GET" && pathname === "/api/bookings") {
        const user = requireAuth(db, bearerToken(request));
        sendJson(response, request, 200, { bookings: listBookings(db, user) });
        return;
      }

      const refundParams = matchPath(pathname, "/api/bookings/:id/refund");
      if (method === "POST" && refundParams) {
        const user = requireAuth(db, bearerToken(request));
        const body = await readJson(request);
        sendJson(response, request, 200, refundBooking(db, user, refundParams.id, body.reason));
        return;
      }

      const bookingParams = matchPath(pathname, "/api/bookings/:id");
      if (method === "GET" && bookingParams) {
        const user = requireAuth(db, bearerToken(request));
        sendJson(response, request, 200, getBookingById(db, user, bookingParams.id));
        return;
      }

      // --- Tickets & Check-ins ---
      if (method === "GET" && pathname === "/api/tickets") {
        const user = requireAuth(db, bearerToken(request));
        const tickets = listTickets(db, user, { eventId: url.searchParams.get("eventId") || "" });
        sendJson(response, request, 200, { tickets });
        return;
      }

      const checkInParams = matchPath(pathname, "/api/tickets/:id/check-in");
      if (method === "POST" && checkInParams) {
        const user = requireAuth(db, bearerToken(request));
        sendJson(response, request, 200, checkInTicket(db, user, checkInParams.id));
        return;
      }

      const ticketParams = matchPath(pathname, "/api/tickets/:id");
      if (method === "GET" && ticketParams) {
        const user = requireAuth(db, bearerToken(request));
        sendJson(response, request, 200, getTicketById(db, user, ticketParams.id));
        return;
      }

      // --- Waitlist & refunds ---
      const waitlistEventParams = matchPath(pathname, "/api/events/:id/waitlist");
      if (method === "POST" && waitlistEventParams) {
        const user = requireAuth(db, bearerToken(request));
        const body = await readJson(request);
        sendJson(response, request, 201, joinWaitlist(db, user, waitlistEventParams.id, body.quantity ?? 1));
        return;
      }

      if (method === "GET" && pathname === "/api/waitlist") {
        const user = requireAuth(db, bearerToken(request));
        sendJson(response, request, 200, { waitlist: listWaitlist(db, user, url.searchParams.get("eventId") || "") });
        return;
      }

      const waitlistClaimParams = matchPath(pathname, "/api/waitlist/:id/claim");
      if (method === "POST" && waitlistClaimParams) {
        const user = requireAuth(db, bearerToken(request));
        sendJson(response, request, 200, claimWaitlist(db, user, waitlistClaimParams.id, await readJson(request)));
        return;
      }

      if (method === "GET" && pathname === "/api/organizer/ticket-room") {
        const user = requireAuth(db, bearerToken(request));
        sendJson(response, request, 200, getOrganizerTicketRoom(db, user));
        return;
      }

      // --- Role Dashboards ---
      if (method === "GET" && pathname === "/api/dashboard/attendee") {
        const user = requireAuth(db, bearerToken(request));
        sendJson(response, request, 200, getAttendeeDashboard(db, user));
        return;
      }

      if (method === "GET" && pathname === "/api/dashboard/organizer") {
        const user = requireAuth(db, bearerToken(request));
        sendJson(response, request, 200, getOrganizerDashboard(db, user));
        return;
      }

      if (method === "GET" && pathname === "/api/dashboard/staff") {
        const user = requireAuth(db, bearerToken(request));
        sendJson(response, request, 200, getStaffDashboard(db, user, { eventId: url.searchParams.get("eventId") || "" }));
        return;
      }

      sendJson(response, request, 404, { error: "Route not found" });
    } catch (error) {
      sendJson(response, request, error.status || 500, { error: error.message || "Unexpected server error" });
    }
  });
}

export function startServer(port = PORT) {
  const db = openDatabase();
  const seedResult = seedCatalogEvents(db);
  const server = createTickoraServer(db);
  server.on("close", () => db.close());
  server.listen(port, () => {
    console.log(`TICKORA backend listening on http://localhost:${port}`);
    console.log(`SQLite database: ${getDatabasePath()}`);
    if (seedResult.seeded) console.log(`Seeded ${seedResult.count} catalog events.`);
  });
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  startServer();
}
