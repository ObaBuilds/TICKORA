import { useCallback, useEffect, useState } from "react";
import { go } from "../App.jsx";
import {
  claimWaitlist,
  formatDate,
  formatMoney,
  getAttendeeDashboard,
  initials,
  refundBooking,
} from "../api.js";

export default function AttendeeDashboard({ user, onLogout }) {
  const [tab, setTab] = useState("Dashboard");
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [actionId, setActionId] = useState("");

  const load = useCallback(() => {
    setLoading(true);
    setError("");
    getAttendeeDashboard()
      .then((res) => {
        setData(res);
        setLoading(false);
      })
      .catch((err) => {
        setError(err.message || "Could not load your dashboard.");
        setLoading(false);
      });
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const profile = data?.user || user;
  const stats = data?.stats || {
    upcomingEventsCount: 0,
    totalBookings: 0,
    purchasedTickets: 0,
    totalSpentCents: 0,
    checkedInCount: 0,
  };
  const upcoming = data?.upcomingBooking || null;
  const recentBookings = data?.recentBookings || [];
  const tickets = data?.tickets || [];
  const waitlist = data?.waitlist || [];

  async function handleRefund(booking) {
    if (booking.status !== "paid" || !window.confirm(`Refund ${booking.reference}? The tickets will be cancelled.`)) return;
    setActionId(booking.id);
    setNotice("");
    try {
      const result = await refundBooking(booking.id, "Refund requested by attendee");
      setNotice(
        result.promotedWaitlist?.length
          ? "Refund completed. The next waitlisted attendee has been offered the released ticket for 24 hours."
          : "Refund completed and the tickets were cancelled.",
      );
      load();
    } catch (err) {
      setNotice(err.message || "Could not process the refund.");
    } finally {
      setActionId("");
    }
  }

  async function handleClaim(entry) {
    setActionId(entry.id);
    setNotice("");
    try {
      await claimWaitlist(entry.id, "card");
      setNotice("Waitlist offer claimed. Your ticket is now in My tickets.");
      setTab("My tickets");
      load();
    } catch (err) {
      setNotice(err.message || "Could not claim this waitlist offer.");
    } finally {
      setActionId("");
    }
  }

  return (
    <main className="react-dashboard">
      <aside className="react-sidebar">
        <button className="react-brand" onClick={() => go("/events")}>
          <span className="react-brand-mark" />
          TICKORA
        </button>
        <p className="react-sidebar-label">Attendee</p>
        <nav>
          {["Dashboard", "My tickets", "Bookings", "Waitlist"].map((item) => (
            <button
              key={item}
              className={item === tab ? "active" : ""}
              onClick={() => setTab(item)}
            >
              {item}
            </button>
          ))}
          <button onClick={() => go("/events")}>Browse events</button>
          <button onClick={onLogout}>Logout</button>
        </nav>
      </aside>

      <section className="react-dashboard-content">
        <header className="react-dashboard-topbar">
          <div>
            <p className="react-eyebrow">Attendee space</p>
            <h1>My Dashboard</h1>
            <p className="muted">
              Welcome back, {profile.name} · {profile.email}
            </p>
          </div>
          <span className="avatar" title={profile.name}>
            {initials(profile.name)}
          </span>
        </header>

        {loading && (
          <div className="react-status-box">
            <p className="muted">Loading your bookings and tickets…</p>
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
                ["Upcoming events", String(stats.upcomingEventsCount)],
                ["Total bookings", String(stats.totalBookings)],
                ["Purchased tickets", String(stats.purchasedTickets)],
                ["Total spent", formatMoney(stats.totalSpentCents)],
              ].map(([label, value]) => (
                <article className="react-stat" key={label}>
                  <span>{label}</span>
                  <strong>{value}</strong>
                </article>
              ))}
            </section>

            {recentBookings.length === 0 && tab !== "Waitlist" ? (
              <section className="react-dashboard-card react-empty-card">
                <h2>No bookings yet.</h2>
                <p className="muted">Browse events to purchase your first ticket.</p>
                <button className="btn btn-primary" onClick={() => go("/events")} style={{ marginTop: 16 }}>
                  Browse events
                </button>
              </section>
            ) : tab === "Waitlist" ? (
              <section className="react-dashboard-card">
                <h3>Waitlist ({waitlist.length})</h3>
                {waitlist.length === 0 ? (
                  <div className="react-empty-card" style={{ marginTop: 14 }}>
                    <p className="muted">You are not waiting for any sold-out events.</p>
                    <button className="btn btn-secondary" onClick={() => go("/events")} style={{ marginTop: 12 }}>
                      Browse events
                    </button>
                  </div>
                ) : (
                  waitlist.map((entry) => (
                    <div className="react-list-row" key={entry.id}>
                      <span className="avatar">{initials(entry.event.title)}</span>
                      <div>
                        <b>{entry.event.title}</b>
                        <small>
                          {entry.quantity} ticket{entry.quantity === 1 ? "" : "s"} · {formatDate(entry.event.startsAt)}
                          {entry.status === "waiting" && entry.position ? ` · Position ${entry.position}` : ""}
                        </small>
                      </div>
                      <span className={`badge ${entry.status === "offered" ? "b-feat" : entry.status === "claimed" ? "b-up" : "b-live"}`}>
                        {entry.status === "offered" ? "Offer ready" : entry.status}
                      </span>
                      {entry.status === "offered" && (
                        <div>
                          <small className="muted" style={{ display: "block", marginBottom: 6 }}>
                            Expires {formatDate(entry.offeredUntil)}
                          </small>
                          <button
                            className="btn btn-primary"
                            disabled={actionId === entry.id}
                            onClick={() => handleClaim(entry)}
                          >
                            {actionId === entry.id ? "Claiming…" : "Claim ticket"}
                          </button>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </section>
            ) : tab === "My tickets" ? (
              <section className="react-dashboard-card">
                <h3>Purchased tickets ({tickets.length})</h3>
                {tickets.map((t) => (
                  <div className="react-list-row" key={t.id}>
                    <span className="avatar">{initials(t.event.title)}</span>
                    <div>
                      <b>{t.event.title}</b>
                      <small>
                        {t.ticketCode} · {formatDate(t.event.startsAt)} · {t.event.city}
                      </small>
                    </div>
                    <span className={`badge ${t.status === "checked_in" ? "b-up" : "b-live"}`}>
                      {t.status === "checked_in" ? "Checked in" : t.status === "cancelled" ? "Cancelled" : "Valid"}
                    </span>
                    <button
                      className="btn btn-secondary"
                      onClick={() => go(`/ticket?id=${encodeURIComponent(t.id)}`)}
                    >
                      View ticket
                    </button>
                  </div>
                ))}
              </section>
            ) : tab === "Bookings" ? (
              <section className="react-dashboard-card">
                <h3>All bookings ({recentBookings.length})</h3>
                {recentBookings.map((b) => (
                  <div className="react-list-row" key={b.id}>
                    <span className="avatar">{initials(b.event.title)}</span>
                    <div>
                      <b>{b.event.title}</b>
                      <small>
                        Ref {b.reference} · {b.quantity} ticket{b.quantity === 1 ? "" : "s"} ·{" "}
                        {formatDate(b.createdAt)}
                      </small>
                    </div>
                    <strong>{formatMoney(b.totalCents)}</strong>
                    <span className="badge b-live">{b.status === "refunded" && b.eventCancellation ? "Event cancelled · Refunded" : b.status}</span>
                    {b.eventCancellation && (
                      <small className="react-cancellation-note">
                        Event cancelled — {b.eventCancellation.message} Your payment has been refunded.
                      </small>
                    )}
                    {b.primaryTicketId && (
                      <button
                        className="btn btn-secondary"
                        onClick={() => go(`/ticket?id=${encodeURIComponent(b.primaryTicketId)}`)}
                      >
                        View ticket
                      </button>
                    )}
                    {b.status === "paid" && (
                      <button
                        className="btn btn-ghost"
                        disabled={actionId === b.id}
                        onClick={() => handleRefund(b)}
                      >
                        {actionId === b.id ? "Refunding…" : "Refund"}
                      </button>
                    )}
                  </div>
                ))}
              </section>
            ) : (
              <div className="react-dashboard-grid">
                <article className="react-dashboard-card react-upcoming">
                  <div className="react-cover" />
                  <div>
                    {upcoming ? (
                      <>
                        <span className={`badge ${upcoming.ticketStatus === "checked_in" ? "b-up" : "b-live"}`}>
                          {upcoming.ticketStatus === "checked_in" ? "Checked in" : "Confirmed"}
                        </span>
                        <h2>{upcoming.eventTitle}</h2>
                        <p className="muted">
                          {formatDate(upcoming.startsAt)} · {upcoming.venue}, {upcoming.city}
                        </p>
                        <p className="muted" style={{ marginBottom: 14 }}>
                          Ticket: <strong>{upcoming.ticketCode}</strong>
                        </p>
                        <button
                          className="btn btn-primary"
                          onClick={() => go(`/ticket?id=${encodeURIComponent(upcoming.ticketId)}`)}
                        >
                          View ticket →
                        </button>
                      </>
                    ) : (
                      <>
                        <h2>No upcoming ticket</h2>
                        <p className="muted">Your paid bookings will appear here.</p>
                      </>
                    )}
                  </div>
                </article>

                <section className="react-dashboard-card">
                  <h3>Recent bookings</h3>
                  {recentBookings.map((b) => {
                    const checkedInCount = b.tickets.filter((t) => t.status === "checked_in").length;
                    const ticketBadge =
                      b.status === "refunded"
                        ? "Refunded"
                        : checkedInCount === b.tickets.length && b.tickets.length > 0
                        ? "Checked in"
                        : checkedInCount > 0
                          ? `${checkedInCount}/${b.tickets.length} checked in`
                          : "Valid";
                    return (
                      <div className="react-list-row" key={b.id}>
                        <span className="avatar">{initials(b.event.title)}</span>
                        <div>
                          <b>{b.event.title}</b>
                          <small>
                            {b.quantity} ticket{b.quantity === 1 ? "" : "s"} · {formatMoney(b.totalCents)} ·{" "}
                            {ticketBadge}
                          </small>
                        </div>
                        {b.primaryTicketId && (
                          <button
                            className="btn btn-secondary"
                            onClick={() => go(`/ticket?id=${encodeURIComponent(b.primaryTicketId)}`)}
                          >
                            View
                          </button>
                        )}
                      </div>
                    );
                  })}
                </section>
              </div>
            )}
          </>
        )}
      </section>
    </main>
  );
}
