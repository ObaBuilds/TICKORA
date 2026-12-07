import { useEffect, useState } from "react";
import { go } from "../App.jsx";
import {
  dashboardRouteForRole,
  formatDate,
  formatEventPrice,
  initials,
  joinWaitlist,
  listEvents,
} from "../api.js";

const CATEGORIES = [
  ["all", "All events"],
  ["music", "Music"],
  ["food", "Food & drink"],
  ["wellness", "Wellness"],
  ["community", "Community"],
  ["learning", "Learning"],
  ["general", "General"],
];

export default function EventsPage({ user, onLogout }) {
  const [searchInput, setSearchInput] = useState("");
  const [query, setQuery] = useState("");
  const [mood, setMood] = useState("all");
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [joiningId, setJoiningId] = useState("");

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    listEvents({ q: query, category: mood })
      .then((data) => {
        if (!active) return;
        setEvents(data.events || []);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(err.message || "Could not load events.");
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [query, mood]);

  function openCheckout(eventId) {
    if (!user) {
      go(`/auth?redirect=${encodeURIComponent(`/checkout?eventId=${eventId}`)}`);
      return;
    }
    go(`/checkout?eventId=${encodeURIComponent(eventId)}`);
  }

  async function joinEventWaitlist(eventId) {
    if (!user) {
      go(`/auth?redirect=${encodeURIComponent("/events")}`);
      return;
    }
    if (user.role !== "attendee") {
      setNotice("Only attendee accounts can join an event waitlist.");
      return;
    }
    setJoiningId(eventId);
    setNotice("");
    try {
      await joinWaitlist(eventId, 1);
      setNotice("You joined the waitlist. We will reserve a ticket for you when one becomes available.");
    } catch (err) {
      setNotice(err.message || "Could not join the waitlist.");
    } finally {
      setJoiningId("");
    }
  }

  function handleSearch(event) {
    event.preventDefault();
    setQuery(searchInput.trim());
  }

  const featured = events[0] || null;

  return (
    <>
      <header className="nav">
        <button className="logo react-text-button" onClick={() => go("/events")}>
          TICKORA
        </button>
        <ul>
          <li>
            <button className="react-nav-button active">Discover</button>
          </li>
          <li>
            <button
              className="react-nav-button"
              onClick={() => document.getElementById("categories")?.scrollIntoView()}
            >
              Categories
            </button>
          </li>
          <li>
            <button
              className="react-nav-button"
              onClick={() => go(user ? dashboardRouteForRole(user.role) : "/auth")}
            >
              {user ? "Dashboard" : "My tickets"}
            </button>
          </li>
          {user?.role === "organizer" && (
            <li>
              <button className="react-nav-button" onClick={() => go("/organizer-dashboard")}>
                My events
              </button>
            </li>
          )}
          {user?.role === "staff" && (
            <li>
              <button className="react-nav-button" onClick={() => go("/staff-dashboard")}>
                Check-in
              </button>
            </li>
          )}
        </ul>
        <div className="react-header-user">
          {user ? (
            <>
              <button
                type="button"
                className="react-nav-button"
                onClick={() => go(dashboardRouteForRole(user.role))}
                title={`${user.name} (${user.role})`}
              >
                <span className="avatar">{initials(user.name)}</span>
              </button>
              <button type="button" className="btn btn-ghost" onClick={onLogout} style={{ padding: "6px 12px" }}>
                Logout
              </button>
            </>
          ) : (
            <button type="button" className="btn btn-primary btn-pill" onClick={() => go("/auth")}>
              Sign in
            </button>
          )}
        </div>
      </header>

      <main className="container">
        <section className="hero-search">
          <p style={{ fontSize: 11, letterSpacing: ".05em", color: "#ddd" }}>
            {user ? `Hi ${user.name}, discover something worth remembering` : "Discover live events on TICKORA"}
          </p>
          <h1>Find your next great moment.</h1>
          <p>Live music, food, culture, and experiences near you.</p>
          <form className="searchbar" onSubmit={handleSearch}>
            <input
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Search events, venues, or cities"
              aria-label="Search events"
            />
            <button className="btn btn-primary" type="submit">
              Search
            </button>
          </form>
        </section>

        <h3 id="categories" style={{ marginTop: 28 }}>
          What are you in the mood for?
        </h3>
        <div className="chips">
          {CATEGORIES.map(([key, label]) => (
            <button
              key={key}
              className={`chip ${mood === key ? "active" : ""}`}
              onClick={() => setMood(key)}
            >
              {label}
            </button>
          ))}
        </div>

        {loading && (
          <div className="react-status-box">
            <p className="muted">Loading published events…</p>
          </div>
        )}

        {!loading && error && (
          <div className="react-status-box react-status-error" role="alert">
            <p>{error}</p>
          </div>
        )}

        {!loading && !error && events.length === 0 && (
          <section className="card react-empty-card">
            <h3>No events found</h3>
            <p className="muted">
              {query || mood !== "all"
                ? "Try clearing your search or choosing another category."
                : "No events have been published yet. Organizers can create events from their dashboard."}
            </p>
            {user?.role === "organizer" && (
              <button className="btn btn-primary" onClick={() => go("/organizer-dashboard")} style={{ marginTop: 14 }}>
                Create an event
              </button>
            )}
          </section>
        )}

        {notice && (
          <div className="react-status-box" role="status" style={{ marginTop: 18 }}>
            <p>{notice}</p>
          </div>
        )}

        {!loading && !error && featured && (
          <>
            <div className="sec-head">
              <h3>Featured event</h3>
              <span className="accent muted">{events.length} live event{events.length === 1 ? "" : "s"}</span>
            </div>
            <div className="grid feature">
              <article className="card feat-card">
                <div className={`thumb event-thumb event-thumb-${featured.category}`}>+</div>
                <div>
                  <span className="badge b-feat">{featured.category}</span>
                  <h2 style={{ margin: "8px 0 4px" }}>{featured.title}</h2>
                  <p className="muted">
                    {formatDate(featured.startsAt)}
                    <br />
                    {featured.venue}, {featured.city}
                  </p>
                  <p style={{ margin: "12px 0" }}>
                    <b>{formatEventPrice(featured.priceCents)}</b> ·{" "}
                    <span className="muted">{featured.seatsLeft} seat{featured.seatsLeft === 1 ? "" : "s"} left</span>
                  </p>
                  <button
                    className="btn btn-primary"
                    disabled={joiningId === featured.id}
                    onClick={() => featured.seatsLeft <= 0 ? joinEventWaitlist(featured.id) : openCheckout(featured.id)}
                  >
                    {joiningId === featured.id ? "Joining…" : featured.seatsLeft <= 0 ? "Join waitlist" : "Get tickets"}
                  </button>
                </div>
              </article>

              <aside className="card" style={{ borderColor: "var(--primary)" }}>
                <h3>Upcoming highlights</h3>
                <p className="muted">Live events published by organizers</p>
                <div className="grid mini" style={{ marginTop: 12 }}>
                  {events.slice(0, 3).map((item) => (
                    <button
                      type="button"
                      key={item.id}
                      className="react-mini-tile"
                      onClick={() => openCheckout(item.id)}
                    >
                      <div className={`thumb event-thumb event-thumb-${item.category}`} />
                      <b>{item.title}</b>
                      <small className="muted">{item.city}</small>
                    </button>
                  ))}
                </div>
              </aside>
            </div>

            <div className="sec-head">
              <h3>Upcoming events</h3>
              <span className="accent muted">Real-time availability</span>
            </div>
            <div className="grid events">
              {events.map((event) => (
                <article className="card event" key={event.id}>
                  <div className={`thumb event-thumb event-thumb-${event.category}`} />
                  <h3>{event.title}</h3>
                  <p className="muted">
                    {formatDate(event.startsAt)} · {event.city}
                  </p>
                  <p className="muted" style={{ marginBottom: 10 }}>
                    {event.venue} · {event.seatsLeft} / {event.capacity} left
                  </p>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                    <b className="accent">{formatEventPrice(event.priceCents)}</b>
                    <button
                      className="btn btn-primary"
                      disabled={joiningId === event.id}
                      onClick={() => event.seatsLeft <= 0 ? joinEventWaitlist(event.id) : openCheckout(event.id)}
                    >
                      {joiningId === event.id ? "Joining…" : event.seatsLeft <= 0 ? "Join waitlist" : "Book"}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </>
        )}
      </main>
    </>
  );
}
