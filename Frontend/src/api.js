const TOKEN_KEY = "tickora_token";
const API_BASE = import.meta.env.VITE_API_BASE || "";

export function getToken() {
  return localStorage.getItem(TOKEN_KEY) || "";
}

export function setToken(token) {
  localStorage.removeItem("tickora_name");
  localStorage.removeItem("tickora_booking");
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

export function clearToken() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem("tickora_name");
  localStorage.removeItem("tickora_booking");
}

async function request(path, { method = "GET", body } = {}) {
  const token = getToken();
  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method,
      headers: {
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(body !== undefined ? { "content-type": "application/json" } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw Object.assign(new Error("Cannot reach the TICKORA server. Make sure the backend is running."), {
      status: 0,
    });
  }

  let data = null;
  try {
    data = await response.json();
  } catch {
    // non-JSON response handled below
  }

  if (!response.ok) {
    if (response.status === 401 && token) {
      clearToken();
      window.dispatchEvent(new Event("tickora:unauthenticated"));
    }
    throw Object.assign(new Error(data?.error || `Request failed (${response.status})`), {
      status: response.status,
      data,
    });
  }

  return data;
}

// --- Auth ---
export function register({ name, email, password, role }) {
  return request("/api/auth/register", { method: "POST", body: { name, email, password, role } });
}

export function login({ email, password }) {
  return request("/api/auth/login", { method: "POST", body: { email, password } });
}

export function getMe() {
  return request("/api/auth/me");
}

// --- Events ---
export function listEvents({ q = "", category = "", organizerId = "" } = {}) {
  const params = new URLSearchParams();
  if (q.trim()) params.set("q", q.trim());
  if (category && category !== "all") params.set("category", category);
  if (organizerId) params.set("organizerId", organizerId);
  const qs = params.toString();
  return request(`/api/events${qs ? `?${qs}` : ""}`);
}

export function getEvent(id) {
  return request(`/api/events/${encodeURIComponent(id)}`);
}

export function createEvent(payload) {
  return request("/api/events", { method: "POST", body: payload });
}

export function cancelEvent(id, message = "") {
  return request(`/api/events/${encodeURIComponent(id)}`, {
    method: "DELETE",
    body: { message },
  });
}

// --- Bookings ---
export function createBooking(payload) {
  return request("/api/bookings", { method: "POST", body: payload });
}

export function listBookings() {
  return request("/api/bookings");
}

export function getBooking(id) {
  return request(`/api/bookings/${encodeURIComponent(id)}`);
}

export function refundBooking(id, reason = "") {
  return request(`/api/bookings/${encodeURIComponent(id)}/refund`, {
    method: "POST",
    body: { reason },
  });
}

// --- Waitlist ---
export function joinWaitlist(eventId, quantity = 1) {
  return request(`/api/events/${encodeURIComponent(eventId)}/waitlist`, {
    method: "POST",
    body: { quantity },
  });
}

export function listWaitlist(eventId = "") {
  const qs = eventId ? `?eventId=${encodeURIComponent(eventId)}` : "";
  return request(`/api/waitlist${qs}`);
}

export function claimWaitlist(entryId, paymentMethod = "card") {
  return request(`/api/waitlist/${encodeURIComponent(entryId)}/claim`, {
    method: "POST",
    body: { paymentMethod },
  });
}

export function getOrganizerTicketRoom() {
  return request("/api/organizer/ticket-room");
}

// --- Tickets & Check-in ---
export function listTickets(eventId = "") {
  const qs = eventId ? `?eventId=${encodeURIComponent(eventId)}` : "";
  return request(`/api/tickets${qs}`);
}

export function getTicket(id) {
  return request(`/api/tickets/${encodeURIComponent(id)}`);
}

export function checkInTicket(idOrCode) {
  return request(`/api/tickets/${encodeURIComponent(idOrCode)}/check-in`, { method: "POST" });
}

// --- Dashboards ---
export function getAttendeeDashboard() {
  return request("/api/dashboard/attendee");
}

export function getOrganizerDashboard() {
  return request("/api/dashboard/organizer");
}

export function getStaffDashboard(eventId = "") {
  const qs = eventId ? `?eventId=${encodeURIComponent(eventId)}` : "";
  return request(`/api/dashboard/staff${qs}`);
}

// --- Formatting & Helpers ---
export function formatMoney(cents) {
  if (!Number.isFinite(cents) || cents <= 0) return "₦0";
  const naira = cents / 100;
  return Number.isInteger(naira)
    ? `₦${naira.toLocaleString()}`
    : `₦${naira.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function formatEventPrice(cents) {
  if (!Number.isFinite(cents) || cents <= 0) return "Free";
  return formatMoney(cents);
}

export function formatDate(iso) {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return String(iso);
  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function initials(name) {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "TK";
  return parts.slice(0, 2).map((part) => part[0]).join("").toUpperCase();
}

export function dashboardRouteForRole(role) {
  if (role === "organizer") return "/organizer-dashboard";
  if (role === "staff") return "/staff-dashboard";
  return "/attendee-dashboard";
}
