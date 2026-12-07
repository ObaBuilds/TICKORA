import { useCallback, useEffect, useState } from "react";
import { go } from "../App.jsx";
import {
  cancelEvent,
  createEvent,
  formatDate,
  formatEventPrice,
  formatMoney,
  getOrganizerDashboard,
  getOrganizerTicketRoom,
  initials,
} from "../api.js";

function toDateInputValue(date) {
  const offset = date.getTimezoneOffset();
  return new Date(date.getTime() - offset * 60_000).toISOString().slice(0, 10);
}

function CreateEventPanel({ onCreated, onCancel }) {
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("music");
  const [venue, setVenue] = useState("");
  const [city, setCity] = useState("");
  const [eventDate, setEventDate] = useState("");
  const [eventHour, setEventHour] = useState("");
  const [eventMinute, setEventMinute] = useState("00");
  const [eventPeriod, setEventPeriod] = useState("PM");
  const [priceNaira, setPriceNaira] = useState("15000");
  const [capacity, setCapacity] = useState("100");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const minimumDate = toDateInputValue(new Date());

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    const parsedPrice = Number(priceNaira);
    const parsedCapacity = Number(capacity);
    if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
      setError("Enter a valid non-negative ticket price in ₦.");
      return;
    }
    if (!Number.isInteger(parsedCapacity) || parsedCapacity < 1) {
      setError("Capacity must be a whole number of at least 1.");
      return;
    }

    if (!eventDate || !eventHour || !eventMinute || !eventPeriod) {
      setError("Choose a date, hour, minute, and AM/PM for the event.");
      return;
    }

    const hour12 = Number(eventHour);
    const hour24 = eventPeriod === "PM"
      ? (hour12 === 12 ? 12 : hour12 + 12)
      : (hour12 === 12 ? 0 : hour12);
    const localStart = `${eventDate}T${String(hour24).padStart(2, "0")}:${eventMinute}`;
    const parsedStart = new Date(localStart);
    if (Number.isNaN(parsedStart.getTime())) {
      setError("Choose a valid date and time.");
      return;
    }
    if (parsedStart.getTime() <= Date.now()) {
      setError("The event date and time must be in the future.");
      return;
    }

    setBusy(true);
    try {
      await createEvent({
        title,
        category,
        venue,
        city,
        startsAt: parsedStart.toISOString(),
        priceCents: Math.round(parsedPrice * 100),
        capacity: parsedCapacity,
        description,
      });
      onCreated();
    } catch (err) {
      setError(err.message || "Could not create event.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="react-dashboard-card" onSubmit={handleSubmit} style={{ marginBottom: 24 }}>
      <div className="react-dashboard-topbar" style={{ marginBottom: 16 }}>
        <div>
          <h3>Create a new event</h3>
          <p className="muted">Published events are immediately available to attendees.</p>
        </div>
        {onCancel && (
          <button type="button" className="btn btn-secondary" onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>

      <div className="react-form-grid">
        <div>
          <label className="muted" htmlFor="ev-title">Event title</label>
          <input
            id="ev-title"
            className="input"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Lagos Tech Live"
            required
          />
        </div>
        <div>
          <label className="muted" htmlFor="ev-category">Category</label>
          <select
            id="ev-category"
            className="input"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            <option value="music">Music</option>
            <option value="food">Food &amp; drink</option>
            <option value="wellness">Wellness</option>
            <option value="community">Community</option>
            <option value="learning">Learning</option>
            <option value="general">General</option>
          </select>
        </div>
        <div>
          <label className="muted" htmlFor="ev-venue">Venue</label>
          <input
            id="ev-venue"
            className="input"
            value={venue}
            onChange={(e) => setVenue(e.target.value)}
            placeholder="e.g. Landmark Centre"
            required
          />
        </div>
        <div>
          <label className="muted" htmlFor="ev-city">City</label>
          <input
            id="ev-city"
            className="input"
            value={city}
            onChange={(e) => setCity(e.target.value)}
            placeholder="e.g. Lagos"
            required
          />
        </div>
        <div>
          <label className="muted" htmlFor="ev-start-date">Start date &amp; time</label>
            <div className="react-date-time-picker" aria-describedby="event-start-help">
              <input
                id="ev-start-date"
                className="input"
                type="date"
                value={eventDate}
                onChange={(e) => setEventDate(e.target.value)}
                min={minimumDate}
                aria-label="Event date"
                required
              />
              <select
                id="ev-start-hour"
                className="input"
                value={eventHour}
                onChange={(e) => setEventHour(e.target.value)}
                aria-label="Event hour"
                required
              >
                <option value="">Hour</option>
                {Array.from({ length: 12 }, (_, index) => index + 1).map((hour) => (
                  <option key={hour} value={hour}>{String(hour).padStart(2, "0")}</option>
                ))}
              </select>
              <select
                id="ev-start-minute"
                className="input"
                value={eventMinute}
                onChange={(e) => setEventMinute(e.target.value)}
                aria-label="Event minute"
                required
              >
                {Array.from({ length: 12 }, (_, index) => String(index * 5).padStart(2, "0")).map((minute) => (
                  <option key={minute} value={minute}>{minute}</option>
                ))}
              </select>
              <select
                id="ev-start-period"
                className="input"
                value={eventPeriod}
                onChange={(e) => setEventPeriod(e.target.value)}
                aria-label="AM or PM"
                required
              >
                <option value="AM">AM</option>
                <option value="PM">PM</option>
              </select>
            </div>
          <small id="event-start-help" className="muted" style={{ display: "block", marginTop: 6 }}>
            Choose the date, hour, minutes, and AM or PM.
          </small>
        </div>
        <div>
          <label className="muted" htmlFor="ev-price">Ticket price (₦)</label>
          <input
            id="ev-price"
            className="input"
            type="number"
            min="0"
            step="1"
            value={priceNaira}
            onChange={(e) => setPriceNaira(e.target.value)}
            required
          />
        </div>
        <div>
          <label className="muted" htmlFor="ev-capacity">Capacity (seats)</label>
          <input
            id="ev-capacity"
            className="input"
            type="number"
            min="1"
            step="1"
            value={capacity}
            onChange={(e) => setCapacity(e.target.value)}
            required
          />
        </div>
        <div>
          <label className="muted" htmlFor="ev-desc">Description (optional)</label>
          <input
            id="ev-desc"
            className="input"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Short summary for attendees"
          />
        </div>
      </div>

      {error && (
        <p className="react-error" role="alert" style={{ marginTop: 12 }}>
          {error}
        </p>
      )}

      <div style={{ marginTop: 16 }}>
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? "Creating event…" : "Publish event"}
        </button>
      </div>
    </form>
  );
}

export default function OrganizerDashboard({ user, onLogout }) {
  const [tab, setTab] = useState("Overview");
  const [showCreate, setShowCreate] = useState(false);
  const [data, setData] = useState(null);
  const [ticketRoom, setTicketRoom] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [cancelingId, setCancelingId] = useState("");

  const load = useCallback(() => {
    setLoading(true);
    setError("");
    Promise.all([getOrganizerDashboard(), getOrganizerTicketRoom()])
      .then(([res, room]) => {
        setData(res);
        setTicketRoom(room);
        setLoading(false);
      })
      .catch((err) => {
        setError(err.message || "Could not load organizer dashboard.");
        setLoading(false);
      });
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function handleCancelEvent(event) {
    if (event.isCancelled || !window.confirm(`Cancel “${event.title}”? Paid attendees will be refunded and notified.`)) return;
    const message = window.prompt(
      "Message to send to attendees:",
      "Event cancelled by the organizer. Paid tickets have been refunded.",
    );
    if (message === null) return;
    setCancelingId(event.id);
    setError("");
    setNotice("");
    try {
      const result = await cancelEvent(event.id, message);
      setNotice(`${event.title} was cancelled. ${result.refundedBookings} booking(s) refunded.`);
      load();
    } catch (err) {
      setError(err.message || "Could not cancel the event.");
    } finally {
      setCancelingId("");
    }
  }

  const profile = data?.user || user;
  const stats = data?.stats || { totalEvents: 0, ticketsSold: 0, totalRevenueCents: 0, attendeeCount: 0 };
  const events = data?.events || [];
  const recentBookings = data?.recentBookings || [];
  const salesByDay = data?.salesByDay || [];
  const maxDayTickets = Math.max(1, ...salesByDay.map((d) => d.tickets));
  const roomStats = ticketRoom?.stats || {
    activeWaitlist: 0,
    offeredTickets: 0,
    completedRefunds: 0,
    availableSeats: 0,
  };
  const roomRefunds = ticketRoom?.refunds || [];
  const roomWaitlist = ticketRoom?.waitlist || [];

  return (
    <main className="react-dashboard">
      <aside className="react-sidebar">
        <button className="react-brand" onClick={() => go("/events")}>
          <span className="react-brand-mark" />
          TICKORA
        </button>
        <p className="react-sidebar-label">Organizer</p>
        <nav>
          {["Overview", "My events", "Create event", "Bookings", "Ticket room"].map((item) => (
            <button
              key={item}
              className={item === tab ? "active" : ""}
              onClick={() => {
                setTab(item);
                if (item === "Create event") setShowCreate(true);
              }}
            >
              {item}
            </button>
          ))}
          <button onClick={() => go("/events")}>Public events</button>
          <button onClick={onLogout}>Logout</button>
        </nav>
      </aside>

      <section className="react-dashboard-content">
        <header className="react-dashboard-topbar">
          <div>
            <p className="react-eyebrow">Organizer space</p>
            <h1>Organizer Dashboard</h1>
            <p className="muted">
              {profile.name} · {profile.email}
            </p>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <button
              className="btn btn-primary"
              type="button"
              onClick={() => setShowCreate((prev) => !prev)}
            >
              {showCreate ? "Close form" : "+ Create event"}
            </button>
            <span className="avatar" title={profile.name}>
              {initials(profile.name)}
            </span>
          </div>
        </header>

        {showCreate && (
          <CreateEventPanel
            onCreated={() => {
              setShowCreate(false);
              setTab("Overview");
              load();
            }}
            onCancel={() => setShowCreate(false)}
          />
        )}

        {loading && (
          <div className="react-status-box">
            <p className="muted">Loading your event performance…</p>
          </div>
        )}

        {!loading && error && (
          <div className="react-status-box react-status-error" role="alert">
            <p>{error}</p>
            <button className="btn btn-secondary" onClick={load} style={{ marginTop: 10 }}>
              Retry
            </button>
          </div>
        )}

        {!loading && !error && (
          <>
            {notice && (
              <div className="react-status-box" role="status" style={{ marginBottom: 18 }}>
                <p>{notice}</p>
              </div>
            )}
            <section className="react-stats">
              {[
                ["Total events", String(stats.totalEvents)],
                ["Tickets sold", String(stats.ticketsSold)],
                ["Total revenue", formatMoney(stats.totalRevenueCents)],
                ["Attendees", String(stats.attendeeCount)],
              ].map(([label, value]) => (
                <article className="react-stat" key={label}>
                  <span>{label}</span>
                  <strong>{value}</strong>
                </article>
              ))}
            </section>

            {events.length === 0 && tab !== "Ticket room" ? (
              <section className="react-dashboard-card react-empty-card">
                <h2>No events yet.</h2>
                <p className="muted">Create your first event to start selling tickets on TICKORA.</p>
                <button className="btn btn-primary" onClick={() => setShowCreate(true)} style={{ marginTop: 16 }}>
                  + Create event
                </button>
              </section>
            ) : tab === "My events" ? (
              <section className="react-dashboard-card">
                <h3>Your events ({events.length})</h3>
                {events.map((ev) => (
                  <div className="react-list-row" key={ev.id}>
                    <span className="avatar">{initials(ev.title)}</span>
                    <div>
                      <b>{ev.title}</b>
                      <small>
                        {formatDate(ev.startsAt)} · {ev.venue}, {ev.city} · {formatEventPrice(ev.priceCents)}
                      </small>
                    </div>
                    <span className="muted">
                      {ev.sold}/{ev.capacity} sold · {ev.checkedInCount} checked in
                    </span>
                    <strong>{formatMoney(ev.revenueCents)}</strong>
                    <div style={{ display: "grid", gap: 6, justifyItems: "end" }}>
                      <span className={`badge ${ev.isCancelled ? "b-live" : "b-up"}`}>
                        {ev.isCancelled ? "Cancelled" : "Published"}
                      </span>
                      {ev.isCancelled ? (
                        <small className="react-cancellation-note">{ev.cancellationMessage}</small>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-ghost"
                          disabled={cancelingId === ev.id}
                          onClick={() => handleCancelEvent(ev)}
                        >
                          {cancelingId === ev.id ? "Cancelling…" : "Cancel event"}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </section>
            ) : tab === "Bookings" ? (
              <section className="react-dashboard-card">
                <h3>Bookings for your events ({recentBookings.length})</h3>
                {recentBookings.length === 0 ? (
                  <p className="muted" style={{ marginTop: 12 }}>
                    No bookings for your events yet.
                  </p>
                ) : (
                  recentBookings.map((b) => (
                    <div className="react-list-row" key={b.id}>
                      <span className="avatar">{initials(b.buyerName)}</span>
                      <div>
                        <b>{b.buyerName}</b>
                        <small>
                          {b.eventTitle} · {b.quantity} ticket{b.quantity === 1 ? "" : "s"} · Ref {b.reference}
                        </small>
                      </div>
                      <strong>{formatMoney(b.totalCents)}</strong>
                    </div>
                  ))
                )}
              </section>
            ) : tab === "Ticket room" ? (
              <section className="react-dashboard-card">
                <div className="react-dashboard-topbar" style={{ marginBottom: 18 }}>
                  <div>
                    <p className="react-eyebrow">Organizer controls</p>
                    <h2>Ticket room</h2>
                    <p className="muted">Refunds release seats and offers are reserved for 24 hours.</p>
                  </div>
                </div>
                <section className="react-stats" style={{ marginBottom: 18 }}>
                  {[
                    ["Active waitlist", String(roomStats.activeWaitlist)],
                    ["Tickets offered", String(roomStats.offeredTickets)],
                    ["Completed refunds", String(roomStats.completedRefunds)],
                    ["Available seats", String(roomStats.availableSeats)],
                  ].map(([label, value]) => (
                    <article className="react-stat" key={label}>
                      <span>{label}</span>
                      <strong>{value}</strong>
                    </article>
                  ))}
                </section>

                <h3>Waitlist and ticket offers</h3>
                {roomWaitlist.length === 0 ? (
                  <p className="muted" style={{ marginTop: 12 }}>No waitlist entries for your events.</p>
                ) : (
                  roomWaitlist.map((entry) => (
                    <div className="react-list-row" key={entry.id}>
                      <span className="avatar">{initials(entry.attendee?.name)}</span>
                      <div>
                        <b>{entry.attendee?.name}</b>
                        <small>
                          {entry.event?.title} · {entry.quantity} ticket{entry.quantity === 1 ? "" : "s"}
                          {entry.status === "waiting" && entry.position ? ` · Position ${entry.position}` : ""}
                        </small>
                      </div>
                      <span className={`badge ${entry.status === "offered" ? "b-feat" : entry.status === "claimed" ? "b-up" : "b-live"}`}>
                        {entry.status}
                      </span>
                      {entry.status === "offered" && <small className="muted">Until {formatDate(entry.offeredUntil)}</small>}
                    </div>
                  ))
                )}

                <h3 style={{ marginTop: 28 }}>Refunds</h3>
                {roomRefunds.length === 0 ? (
                  <p className="muted" style={{ marginTop: 12 }}>No refunds have been processed for your events.</p>
                ) : (
                  roomRefunds.map((refund) => (
                    <div className="react-list-row" key={refund.id}>
                      <span className="avatar">{initials(refund.attendee?.name)}</span>
                      <div>
                        <b>{refund.eventTitle}</b>
                        <small>{refund.attendee?.name} · Ref {refund.reference} · {formatDate(refund.createdAt)}</small>
                      </div>
                      <strong>{formatMoney(refund.amountCents)}</strong>
                      <span className="badge b-live">{refund.status}</span>
                    </div>
                  ))
                )}
              </section>
            ) : (
              <div className="react-dashboard-grid">
                <section className="react-dashboard-card">
                  <h3>Sales overview</h3>
                  <p className="muted">Tickets sold over the last 7 days.</p>
                  <div className="react-bars">
                    {salesByDay.map((day) => {
                      const pct = day.tickets === 0 ? 4 : Math.max(12, Math.round((day.tickets / maxDayTickets) * 100));
                      return (
                        <i
                          key={day.date}
                          style={{ height: `${pct}%`, opacity: day.tickets === 0 ? 0.25 : 1 }}
                          title={`${day.label}: ${day.tickets} ticket(s)`}
                        />
                      );
                    })}
                  </div>
                  <div className="react-chart-labels">
                    {salesByDay.map((day) => (
                      <span key={day.date}>{day.label}</span>
                    ))}
                  </div>

                  <h3 style={{ marginTop: 28 }}>Event performance</h3>
                  {events.map((ev) => (
                    <div className="react-list-row" key={ev.id}>
                      <div>
                        <b>{ev.title}</b>
                        <small>
                          {ev.sold}/{ev.capacity} sold · {ev.attendeeCount} attendee{ev.attendeeCount === 1 ? "" : "s"} ·{" "}
                          {ev.checkedInCount} checked in
                        </small>
                      </div>
                      <strong>{formatMoney(ev.revenueCents)}</strong>
                    </div>
                  ))}
                </section>

                <section className="react-dashboard-card">
                  <p className="react-eyebrow">Total event revenue</p>
                  <strong className="react-revenue">{formatMoney(stats.totalRevenueCents)}</strong>
                  <span className="badge b-live">{stats.ticketsSold} tickets sold</span>

                  <h3 style={{ marginTop: 28 }}>Recent bookings</h3>
                  {recentBookings.length === 0 ? (
                    <p className="muted" style={{ marginTop: 12 }}>
                      No bookings for your events yet.
                    </p>
                  ) : (
                    recentBookings.map((b) => (
                      <div className="react-list-row" key={b.id}>
                        <span className="avatar">{initials(b.buyerName)}</span>
                        <div>
                          <b>{b.buyerName}</b>
                          <small>
                            {b.eventTitle} · {b.quantity} ticket{b.quantity === 1 ? "" : "s"}
                          </small>
                        </div>
                        <strong>{formatMoney(b.totalCents)}</strong>
                      </div>
                    ))
                  )}
                </section>
              </div>
            )}
          </>
        )}
      </section>
    </main>
  );
}
