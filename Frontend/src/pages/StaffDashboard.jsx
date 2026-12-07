import { useCallback, useEffect, useState } from "react";
import { go } from "../App.jsx";
import { checkInTicket, formatDate, getStaffDashboard, initials } from "../api.js";

export default function StaffDashboard({ user, onLogout }) {
  const [tab, setTab] = useState("Scan tickets");
  const [selectedEventId, setSelectedEventId] = useState("");
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [ticketInput, setTicketInput] = useState("");
  const [scanning, setScanning] = useState(false);
  const [scanResult, setScanResult] = useState(null);

  const load = useCallback((eventId = selectedEventId) => {
    setLoading(true);
    setError("");
    getStaffDashboard(eventId)
      .then((res) => {
        setData(res);
        setLoading(false);
      })
      .catch((err) => {
        setError(err.message || "Could not load staff dashboard.");
        setLoading(false);
      });
  }, [selectedEventId]);

  useEffect(() => {
    load(selectedEventId);
  }, [load, selectedEventId]);

  async function handleCheckIn(idOrCode) {
    const code = String(idOrCode || "").trim();
    if (!code) return;
    setScanning(true);
    setScanResult(null);
    try {
      const res = await checkInTicket(code);
      setScanResult({
        ok: true,
        message: res.message,
        ticketCode: res.ticket.ticketCode,
      });
      setTicketInput("");
      load(selectedEventId);
    } catch (err) {
      setScanResult({
        ok: false,
        message: err.message || "Check-in failed.",
      });
    } finally {
      setScanning(false);
    }
  }

  function handleFormSubmit(e) {
    e.preventDefault();
    handleCheckIn(ticketInput);
  }

  const profile = data?.user || user;
  const stats = data?.stats || { awaitingCheckIn: 0, checkedInCount: 0, totalTickets: 0 };
  const events = data?.events || [];
  const selectedEvent = data?.selectedEvent || null;
  const ticketsAwaiting = data?.ticketsAwaiting || [];
  const ticketsCheckedIn = data?.ticketsCheckedIn || [];

  return (
    <main className="react-dashboard">
      <aside className="react-sidebar">
        <button className="react-brand" onClick={() => go("/events")}>
          <span className="react-brand-mark" />
          TICKORA
        </button>
        <p className="react-sidebar-label">Staff</p>
        <nav>
          {["Scan tickets", "Check-in log"].map((item) => (
            <button
              key={item}
              className={item === tab ? "active" : ""}
              onClick={() => setTab(item)}
            >
              {item}
            </button>
          ))}
          <button onClick={() => go("/events")}>Events</button>
          <button onClick={onLogout}>Logout</button>
        </nav>
      </aside>

      <section className="react-dashboard-content">
        <header className="react-dashboard-topbar">
          <div>
            <p className="react-eyebrow">Staff space</p>
            <h1>Ticket Check-In</h1>
            <p className="muted">
              {profile.name} · {profile.email}
            </p>
          </div>
          <span className="avatar" title={profile.name}>
            {initials(profile.name)}
          </span>
        </header>

        {loading && (
          <div className="react-status-box">
            <p className="muted">Loading tickets and check-in queue…</p>
          </div>
        )}

        {!loading && error && (
          <div className="react-status-box react-status-error" role="alert">
            <p>{error}</p>
            <button className="btn btn-secondary" onClick={() => load(selectedEventId)} style={{ marginTop: 10 }}>
              Retry
            </button>
          </div>
        )}

        {!loading && !error && (
          <>
            <section className="react-stats">
              {[
                ["Awaiting check-in", String(stats.awaitingCheckIn)],
                ["Checked in", String(stats.checkedInCount)],
                ["Total tickets", String(stats.totalTickets)],
                ["Published events", String(events.length)],
              ].map(([label, value]) => (
                <article className="react-stat" key={label}>
                  <span>{label}</span>
                  <strong>{value}</strong>
                </article>
              ))}
            </section>

            {events.length > 0 && (
              <div style={{ marginBottom: 20 }}>
                <label className="muted" htmlFor="staff-event-filter">
                  Filter by event
                </label>
                <select
                  id="staff-event-filter"
                  className="input"
                  value={selectedEventId}
                  onChange={(e) => setSelectedEventId(e.target.value)}
                  style={{ marginTop: 6, maxWidth: 420 }}
                >
                  <option value="">All events</option>
                  {events.map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      {ev.title} ({ev.checkedInCount}/{ev.sold} checked in)
                    </option>
                  ))}
                </select>
              </div>
            )}

            {tab === "Check-in log" ? (
              <section className="react-dashboard-card">
                <h3>Checked-in tickets ({ticketsCheckedIn.length})</h3>
                {ticketsCheckedIn.length === 0 ? (
                  <p className="muted" style={{ marginTop: 12 }}>
                    No tickets checked in yet.
                  </p>
                ) : (
                  ticketsCheckedIn.map((t) => (
                    <div className="react-list-row" key={t.id}>
                      <span className="avatar">{initials(t.holderName)}</span>
                      <div>
                        <b>{t.holderName}</b>
                        <small>
                          {t.ticketCode} · {t.event.title} · Checked in {formatDate(t.checkedInAt)}
                        </small>
                      </div>
                      <span className="badge b-up">Checked in</span>
                    </div>
                  ))
                )}
              </section>
            ) : (
              <div className="react-staff-grid">
                <section className="react-dashboard-card">
                  <h3>Verify &amp; Check in ticket</h3>
                  <p className="muted" style={{ marginTop: 4 }}>
                    Enter a ticket code (e.g. TCK-...) or select a ticket awaiting check-in below.
                  </p>

                  <form onSubmit={handleFormSubmit} style={{ display: "flex", gap: 10, marginTop: 16 }}>
                    <input
                      className="input"
                      value={ticketInput}
                      onChange={(e) => setTicketInput(e.target.value)}
                      placeholder="Enter ticket code or ID"
                      aria-label="Ticket code or ID"
                    />
                    <button className="btn btn-primary" type="submit" disabled={scanning || !ticketInput.trim()}>
                      {scanning ? "Checking…" : "Check in"}
                    </button>
                  </form>

                  {scanResult && (
                    <div
                      role="status"
                      className={scanResult.ok ? "react-scan-status" : "react-scan-error"}
                      style={{ marginTop: 16, maxWidth: "100%" }}
                    >
                      {scanResult.ok ? `✓ ${scanResult.message}` : `✕ ${scanResult.message}`}
                    </div>
                  )}

                  <h3 style={{ marginTop: 28 }}>Tickets awaiting check-in ({ticketsAwaiting.length})</h3>
                  {ticketsAwaiting.length === 0 ? (
                    <p className="muted" style={{ marginTop: 10 }}>
                      No tickets awaiting check-in.
                    </p>
                  ) : (
                    ticketsAwaiting.map((t) => (
                      <div className="react-list-row" key={t.id}>
                        <span className="avatar">{initials(t.holderName)}</span>
                        <div>
                          <b>{t.holderName}</b>
                          <small>
                            {t.ticketCode} · {t.event.title} · Ref {t.bookingReference}
                          </small>
                        </div>
                        <button
                          type="button"
                          className="btn btn-primary"
                          disabled={scanning}
                          onClick={() => handleCheckIn(t.id)}
                        >
                          Check in
                        </button>
                      </div>
                    ))
                  )}
                </section>

                <aside className="react-dashboard-card">
                  <p className="react-eyebrow">Event info</p>
                  <div className="react-cover" />
                  {selectedEvent ? (
                    <>
                      <h3 style={{ marginTop: 14 }}>{selectedEvent.title}</h3>
                      <p className="muted">
                        {formatDate(selectedEvent.startsAt)} · {selectedEvent.venue}, {selectedEvent.city}
                      </p>
                      <hr />
                      <div className="react-stat-line">
                        <span>Checked in</span>
                        <b>{selectedEvent.checkedInCount}</b>
                      </div>
                      <div className="react-stat-line">
                        <span>Awaiting check-in</span>
                        <b>{selectedEvent.awaitingCount}</b>
                      </div>
                      <div className="react-stat-line">
                        <span>Capacity</span>
                        <b>{selectedEvent.capacity}</b>
                      </div>
                    </>
                  ) : (
                    <>
                      <h3 style={{ marginTop: 14 }}>No events yet</h3>
                      <p className="muted">Events created by organizers will appear here.</p>
                    </>
                  )}
                </aside>
              </div>
            )}
          </>
        )}
      </section>
    </main>
  );
}
