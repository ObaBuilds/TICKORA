import { useEffect, useState } from "react";
import { go } from "../App.jsx";
import { dashboardRouteForRole, formatDate, formatMoney, getTicket, listTickets } from "../api.js";

function qrCellsFromCode(code) {
  const source = String(code || "TICKORA");
  let seed = 2166136261;
  for (let i = 0; i < source.length; i += 1) {
    seed ^= source.charCodeAt(i);
    seed = Math.imul(seed, 16777619);
  }
  const cells = [];
  for (let i = 0; i < 64; i += 1) {
    const row = Math.floor(i / 8);
    const col = i % 8;
    const corner =
      (row < 2 && col < 2) ||
      (row < 2 && col > 5) ||
      (row > 5 && col < 2);
    if (corner) {
      cells.push(true);
    } else {
      seed = Math.imul(seed ^ (i + 17), 16777619) >>> 0;
      cells.push((seed & 1) === 1);
    }
  }
  return cells;
}

export default function TicketPage({ user, ticketId }) {
  const [data, setData] = useState(null);
  const [ticketsList, setTicketsList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");

    if (ticketId) {
      getTicket(ticketId)
        .then((res) => {
          if (!active) return;
          setData(res);
          setTicketsList([]);
          setLoading(false);
        })
        .catch((err) => {
          if (!active) return;
          setError(err.message || "Could not load ticket.");
          setLoading(false);
        });
    } else {
      listTickets()
        .then((res) => {
          if (!active) return;
          setData(null);
          setTicketsList(res.tickets || []);
          setLoading(false);
        })
        .catch((err) => {
          if (!active) return;
          setError(err.message || "Could not load tickets.");
          setLoading(false);
        });
    }

    return () => {
      active = false;
    };
  }, [ticketId]);

  if (loading) {
    return (
      <main className="ticket-page">
        <section className="ticket-empty">
          <p className="react-eyebrow">My tickets</p>
          <h1>Loading ticket…</h1>
          <p className="muted">Fetching your saved ticket from TICKORA.</p>
        </section>
      </main>
    );
  }

  if (error) {
    return (
      <main className="ticket-page">
        <section className="ticket-empty">
          <p className="react-eyebrow">My tickets</p>
          <h1>Ticket unavailable</h1>
          <p className="muted" role="alert">
            {error}
          </p>
          <div className="ticket-actions">
            <button className="btn btn-primary" onClick={() => go(dashboardRouteForRole(user.role))}>
              Back to dashboard
            </button>
            <button className="btn btn-secondary" onClick={() => go("/events")}>
              Browse events
            </button>
          </div>
        </section>
      </main>
    );
  }

  if (!ticketId) {
    if (ticketsList.length === 0) {
      return (
        <main className="ticket-page">
          <section className="ticket-empty">
            <p className="react-eyebrow">My tickets</p>
            <h1>No ticket yet</h1>
            <p className="muted">No bookings yet. Browse events to purchase your first ticket.</p>
            <div className="ticket-actions">
              <button className="btn btn-primary" onClick={() => go("/events")}>
                Browse events
              </button>
              <button className="btn btn-secondary" onClick={() => go(dashboardRouteForRole(user.role))}>
                Back to dashboard
              </button>
            </div>
          </section>
        </main>
      );
    }

    return (
      <main className="ticket-page">
        <section className="ticket-card">
          <div className="ticket-card-header">
            <div>
              <p className="react-eyebrow">TICKORA · My tickets</p>
              <h1>Saved tickets ({ticketsList.length})</h1>
              <p className="muted">{user.name} · {user.email}</p>
            </div>
            <button className="btn btn-secondary" onClick={() => go(dashboardRouteForRole(user.role))}>
              Back to dashboard
            </button>
          </div>
          <div className="ticket-divider" />
          <div className="react-ticket-list">
            {ticketsList.map((item) => (
              <div className="react-list-row" key={item.id}>
                <div>
                  <b>{item.event.title}</b>
                  <small>
                    {item.ticketCode} · {formatDate(item.event.startsAt)} · {item.event.city}
                  </small>
                </div>
                <span className={`badge ${item.status === "checked_in" ? "b-up" : "b-live"}`}>
                  {item.status === "checked_in" ? "Checked in" : "Valid"}
                </span>
                <button
                  className="btn btn-primary"
                  onClick={() => go(`/ticket?id=${encodeURIComponent(item.id)}`)}
                >
                  View ticket
                </button>
              </div>
            ))}
          </div>
        </section>
      </main>
    );
  }

  const { ticket, event, booking, checkIn } = data;
  const cells = qrCellsFromCode(ticket.ticketCode);
  const statusLabel =
    ticket.status === "checked_in" ? "Checked in" : ticket.status === "cancelled" ? "Cancelled" : "Valid";

  return (
    <main className="ticket-page">
      <section className="ticket-card">
        <div className="ticket-card-header">
          <div>
            <p className="react-eyebrow">TICKORA · Digital ticket</p>
            <h1>{event.title}</h1>
            <p className="muted">
              {formatDate(event.startsAt)} · {event.venue}, {event.city}
            </p>
          </div>
          <span className={`badge ${ticket.status === "checked_in" ? "b-up" : "b-live"}`}>{statusLabel}</span>
        </div>

        <div className="ticket-divider" />

        <div className="ticket-details">
          <div>
            <span className="muted">Ticket holder</span>
            <strong>{ticket.holderName}</strong>
          </div>
          <div>
            <span className="muted">Ticket code</span>
            <strong>{ticket.ticketCode}</strong>
          </div>
          <div>
            <span className="muted">Booking ref</span>
            <strong>{booking.reference}</strong>
          </div>
          <div>
            <span className="muted">Total paid</span>
            <strong>{formatMoney(booking.totalCents)}</strong>
          </div>
        </div>

        <div className="ticket-qr" aria-label={`QR code for ${ticket.ticketCode}`}>
          {cells.map((filled, index) => (
            <i key={index} className={filled ? "" : "light"} />
          ))}
        </div>
        <p className="ticket-note">
          Code: <strong>{ticket.ticketCode}</strong> · Show this ticket at the venue entrance.
          {checkIn && ` Checked in at ${formatDate(checkIn.checkedInAt)}.`}
        </p>

        <div className="ticket-actions">
          <button className="btn btn-primary" onClick={() => window.print()}>
            Print ticket
          </button>
          <button className="btn btn-secondary" onClick={() => go("/ticket")}>
            All my tickets
          </button>
          <button className="btn btn-secondary" onClick={() => go(dashboardRouteForRole(user.role))}>
            Back to dashboard
          </button>
        </div>
      </section>
    </main>
  );
}
