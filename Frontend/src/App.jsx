import { useCallback, useEffect, useState } from "react";
import WelcomePage from "./pages/WelcomePage.jsx";
import HeroPage from "./pages/HeroPage.jsx";
import AuthPage from "./pages/AuthPage.jsx";
import EventsPage from "./pages/EventsPage.jsx";
import CheckoutPage from "./pages/CheckoutPage.jsx";
import TicketPage from "./pages/TicketPage.jsx";
import AttendeeDashboard from "./pages/AttendeeDashboard.jsx";
import OrganizerDashboard from "./pages/OrganizerDashboard.jsx";
import StaffDashboard from "./pages/StaffDashboard.jsx";
import DesignSystemPage from "./pages/DesignSystemPage.jsx";
import MobilePage from "./pages/MobilePage.jsx";
import { clearToken, dashboardRouteForRole, getMe, getToken, setToken } from "./api.js";

export function go(path) {
  window.location.hash = path;
}

function parseRoute() {
  const raw = window.location.hash.replace(/^#/, "") || "/";
  const normalized = raw.startsWith("/") ? raw : `/${raw}`;
  const [pathname, search = ""] = normalized.split("?");
  return { pathname, searchParams: new URLSearchParams(search) };
}

const PROTECTED_ROUTES = new Set([
  "/checkout",
  "/ticket",
  "/attendee-dashboard",
  "/organizer-dashboard",
  "/staff-dashboard",
]);

function AuthRedirect({ to }) {
  useEffect(() => {
    go(to);
  }, [to]);
  return (
    <main className="ticket-page">
      <section className="ticket-empty">
        <p className="react-eyebrow">TICKORA</p>
        <p className="muted">Redirecting…</p>
      </section>
    </main>
  );
}

export default function App() {
  const [routeState, setRouteState] = useState(parseRoute);
  const [user, setUser] = useState(null);
  const [authReady, setAuthReady] = useState(() => !getToken());

  const refreshUser = useCallback(async () => {
    const token = getToken();
    if (!token) {
      setUser(null);
      setAuthReady(true);
      return null;
    }
    try {
      const data = await getMe();
      setUser(data.user);
      setAuthReady(true);
      return data.user;
    } catch {
      clearToken();
      setUser(null);
      setAuthReady(true);
      return null;
    }
  }, []);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  useEffect(() => {
    const onHashChange = () => setRouteState(parseRoute());
    const onUnauthenticated = () => {
      setUser(null);
      setAuthReady(true);
      go("/auth");
    };
    window.addEventListener("hashchange", onHashChange);
    window.addEventListener("tickora:unauthenticated", onUnauthenticated);
    return () => {
      window.removeEventListener("hashchange", onHashChange);
      window.removeEventListener("tickora:unauthenticated", onUnauthenticated);
    };
  }, []);

  function handleAuthenticated(authResult) {
    setToken(authResult.token);
    setUser(authResult.user);
    setAuthReady(true);
    const redirect = routeState.searchParams.get("redirect");
    if (redirect && redirect.startsWith("/")) {
      go(redirect);
    } else {
      go(dashboardRouteForRole(authResult.user.role));
    }
  }

  function handleLogout() {
    clearToken();
    setUser(null);
    go("/auth");
  }

  const { pathname, searchParams } = routeState;

  if (PROTECTED_ROUTES.has(pathname) && !authReady) {
    return (
      <main className="ticket-page">
        <section className="ticket-empty">
          <p className="react-eyebrow">TICKORA</p>
          <h1>Checking session…</h1>
          <p className="muted">Verifying your account with the server.</p>
        </section>
      </main>
    );
  }

  if (PROTECTED_ROUTES.has(pathname) && !user) {
    return <AuthRedirect to={`/auth?redirect=${encodeURIComponent(pathname + (searchParams.toString() ? `?${searchParams.toString()}` : ""))}`} />;
  }

  if (pathname === "/") return <WelcomePage user={user} />;
  if (pathname === "/hero") return <HeroPage user={user} />;
  if (pathname === "/auth") return <AuthPage user={user} onAuthenticated={handleAuthenticated} onLogout={handleLogout} />;
  if (pathname === "/events") return <EventsPage user={user} onLogout={handleLogout} />;
  if (pathname === "/checkout") return <CheckoutPage user={user} eventId={searchParams.get("eventId") || ""} />;
  if (pathname === "/ticket") return <TicketPage user={user} ticketId={searchParams.get("id") || ""} />;
  if (pathname === "/attendee-dashboard") {
    if (user.role !== "attendee") return <AuthRedirect to={dashboardRouteForRole(user.role)} />;
    return <AttendeeDashboard user={user} onLogout={handleLogout} />;
  }
  if (pathname === "/organizer-dashboard") {
    if (user.role !== "organizer") return <AuthRedirect to={dashboardRouteForRole(user.role)} />;
    return <OrganizerDashboard user={user} onLogout={handleLogout} />;
  }
  if (pathname === "/staff-dashboard") {
    if (user.role !== "staff") return <AuthRedirect to={dashboardRouteForRole(user.role)} />;
    return <StaffDashboard user={user} onLogout={handleLogout} />;
  }
  if (pathname === "/design-system") return <DesignSystemPage />;
  if (pathname === "/mobile") return <MobilePage />;
  return <WelcomePage user={user} />;
}
