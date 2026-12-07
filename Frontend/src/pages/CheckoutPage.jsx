import { useEffect, useState } from "react";
import { go } from "../App.jsx";
import {
  createBooking,
  dashboardRouteForRole,
  formatDate,
  formatEventPrice,
  formatMoney,
  getEvent,
  initials,
  listEvents,
} from "../api.js";

export default function CheckoutPage({ user, eventId }) {
  const [eventsList, setEventsList] = useState([]);
  const [selectedEvent, setSelectedEvent] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [quantity, setQuantity] = useState(1);
  const [method, setMethod] = useState("card");
  const [card, setCard] = useState("");
  const [cvv, setCvv] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [toast, setToast] = useState("");

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");

    const load = eventId
      ? getEvent(eventId).then((data) => ({ selected: data.event, all: [] }))
      : listEvents().then((data) => ({
          selected: data.events?.[0] || null,
          all: data.events || [],
        }));

    load
      .then(({ selected, all }) => {
        if (!active) return;
        setSelectedEvent(selected);
        setEventsList(all);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(err.message || "Could not load event for checkout.");
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [eventId]);

  const maxQuantity = selectedEvent ? Math.min(10, Math.max(1, selectedEvent.seatsLeft)) : 1;
  const unitPriceCents = selectedEvent?.priceCents ?? 0;
  const subtotalCents = unitPriceCents * quantity;
  const serviceFeeCents = subtotalCents > 0 ? Math.round(subtotalCents * 0.05) : 0;
  const totalCents = subtotalCents + serviceFeeCents;

  async function complete(event) {
    event.preventDefault();
    if (!selectedEvent) return;
    if (user.role !== "attendee") {
      setToast("Only attendee accounts can complete ticket purchases.");
      return;
    }
    if (method === "card" && card.replace(/\s/g, "").length !== 16) {
      setToast("Enter a valid 16-digit card number.");
      return;
    }
    if (method === "card" && cvv.length !== 3) {
      setToast("Enter a valid 3-digit CVV.");
      return;
    }

    setSubmitting(true);
    setToast("");
    try {
      const result = await createBooking({
        eventId: selectedEvent.id,
        quantity,
        paymentMethod: method,
      });
      const firstTicketId = result.tickets?.[0]?.id;
      if (firstTicketId) {
        go(`/ticket?id=${encodeURIComponent(firstTicketId)}`);
      } else {
        go("/ticket");
      }
    } catch (err) {
      setToast(err.message || "Could not complete booking.");
      setSubmitting(false);
    }
  }

  return (
    <div className="shell">
      <aside className="side">
        <button className="logo react-text-button" onClick={() => go("/events")}>
          TICKORA
        </button>
        <div className="step active">
          <i>1</i>Tickets
        </div>
        <div className="step">
          <i>2</i>Payment
        </div>
        <div className="step">
          <i>3</i>Confirm
        </div>
        <button className="react-back-link" onClick={() => go("/events")}>
          ← Back to events
        </button>
      </aside>

      <main className="container" style={{ width: "100%" }}>
        <header className="react-checkout-header">
          <div>
            <h2>Booking &amp; Checkout</h2>
            <p className="muted">Secure your tickets in a few quick steps</p>
          </div>
          <span className="avatar" title={user.name}>
            {initials(user.name)}
          </span>
        </header>

        {loading && (
          <div className="react-status-box" style={{ marginTop: 24 }}>
            <p className="muted">Loading checkout details…</p>
          </div>
        )}

        {!loading && error && (
          <div className="card react-empty-card" style={{ marginTop: 24 }}>
            <h3>Unable to load event</h3>
            <p className="muted">{error}</p>
            <button className="btn btn-primary" onClick={() => go("/events")} style={{ marginTop: 14 }}>
              Browse events
            </button>
          </div>
        )}

        {!loading && !error && !selectedEvent && (
          <div className="card react-empty-card" style={{ marginTop: 24 }}>
            <h3>No events available</h3>
            <p className="muted">There are no published events available for booking yet.</p>
            <button className="btn btn-primary" onClick={() => go("/events")} style={{ marginTop: 14 }}>
              Back to events
            </button>
          </div>
        )}

        {!loading && !error && selectedEvent && (
          <>
            {user.role !== "attendee" && (
              <div className="react-status-box react-status-error" style={{ marginTop: 18 }}>
                <p>
                  You are signed in as <strong>{user.role}</strong>. Switch to an attendee account to buy tickets.{" "}
                  <button
                    type="button"
                    className="react-link-inline"
                    onClick={() => go(dashboardRouteForRole(user.role))}
                  >
                    Return to your dashboard
                  </button>
                </p>
              </div>
            )}

            {eventsList.length > 1 && (
              <div style={{ marginTop: 16 }}>
                <label className="muted" htmlFor="checkout-event-select">
                  Select event
                </label>
                <select
                  id="checkout-event-select"
                  className="input"
                  value={selectedEvent.id}
                  onChange={(e) => {
                    const next = eventsList.find((item) => item.id === e.target.value);
                    if (next) {
                      setSelectedEvent(next);
                      setQuantity(1);
                    }
                  }}
                  style={{ marginTop: 6, maxWidth: 420 }}
                >
                  {eventsList.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.title} ({item.city}) — {formatEventPrice(item.priceCents)}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="co">
              <div className="grid">
                <section className="card">
                  <h3>Order summary</h3>
                  <div style={{ display: "flex", gap: 20, marginTop: 14 }}>
                    <div className="event-mini">
                      <b>{selectedEvent.title}</b>
                      <br />
                      {formatDate(selectedEvent.startsAt)}
                      <br />
                      {selectedEvent.city}
                    </div>
                    <div style={{ flex: 1 }}>
                      <div className="row">
                        <span className="muted">
                          Tickets ({selectedEvent.seatsLeft} left)
                        </span>
                        <select
                          aria-label="Ticket quantity"
                          value={quantity}
                          disabled={selectedEvent.seatsLeft <= 0}
                          onChange={(event) => setQuantity(Number(event.target.value))}
                          className="input"
                          style={{ width: 70, padding: 4 }}
                        >
                          {Array.from({ length: maxQuantity }, (_, idx) => idx + 1).map((num) => (
                            <option key={num} value={num}>
                              {num}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="row">
                        <span className="muted">Ticket price</span>
                        <span>{formatMoney(subtotalCents)}</span>
                      </div>
                      <div className="row">
                        <span className="muted">Service fee</span>
                        <span>{formatMoney(serviceFeeCents)}</span>
                      </div>
                      <div className="row total">
                        <span>Total</span>
                        <span>{formatMoney(totalCents)}</span>
                      </div>
                    </div>
                  </div>
                </section>

                <section className="card">
                  <h3>Payment method</h3>
                  <p className="muted">Choose how you&apos;d like to pay</p>
                  {[
                    ["card", "Card"],
                    ["ussd", "USSD"],
                    ["bank", "Bank transfer"],
                  ].map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      className={`pay ${method === key ? "sel" : ""}`}
                      onClick={() => setMethod(key)}
                    >
                      <span>{label}</span>
                      <span className="radio" />
                    </button>
                  ))}

                  {method === "card" && (
                    <div style={{ marginTop: 16 }}>
                      <label className="muted" htmlFor="card">
                        Card number
                      </label>
                      <input
                        id="card"
                        className="input"
                        inputMode="numeric"
                        value={card}
                        onChange={(event) =>
                          setCard(
                            event.target.value
                              .replace(/\D/g, "")
                              .slice(0, 16)
                              .replace(/(.{4})/g, "$1 ")
                              .trim(),
                          )
                        }
                        placeholder="0000 0000 0000 0000"
                        style={{ marginTop: 6 }}
                      />
                      <label className="muted" htmlFor="cvv" style={{ display: "block", marginTop: 12 }}>
                        CVV
                      </label>
                      <input
                        id="cvv"
                        className="input"
                        type="password"
                        inputMode="numeric"
                        maxLength="3"
                        value={cvv}
                        onChange={(event) => setCvv(event.target.value.replace(/\D/g, "").slice(0, 3))}
                        placeholder="123"
                        style={{ marginTop: 6, width: 120 }}
                      />
                    </div>
                  )}

                  <button
                    className="btn btn-primary btn-block"
                    disabled={submitting || selectedEvent.seatsLeft <= 0 || user.role !== "attendee"}
                    onClick={complete}
                    style={{ marginTop: 16 }}
                  >
                    {selectedEvent.seatsLeft <= 0
                      ? "Sold out"
                      : submitting
                        ? "Processing booking…"
                        : "Complete booking"}
                  </button>
                </section>
              </div>

              <aside className="card" style={{ alignSelf: "start" }}>
                <h3>Your booking</h3>
                <p className="muted">Issued to your verified account</p>
                <div style={{ background: "var(--bg)", borderRadius: 12, padding: 14, margin: "12px 0" }}>
                  <p className="muted">Ticket holder</p>
                  <b>{user.name}</b>
                  <p className="muted" style={{ fontSize: 12 }}>
                    {user.email}
                  </p>
                </div>
                <div className="row">
                  <span className="muted">Tickets × {quantity}</span>
                  <span>{formatMoney(subtotalCents)}</span>
                </div>
                <div className="row">
                  <span className="muted">Service fee</span>
                  <span>{formatMoney(serviceFeeCents)}</span>
                </div>
                <div className="row total">
                  <span>Total</span>
                  <span>{formatMoney(totalCents)}</span>
                </div>
                <div className="secure">
                  <b>✓</b>
                  <div>
                    <b>Secure checkout</b>
                    <p className="muted">Saved directly to your TICKORA account</p>
                  </div>
                </div>
              </aside>
            </div>
          </>
        )}
      </main>

      {toast && (
        <button className="react-toast" onClick={() => setToast("")}>
          {toast}
        </button>
      )}
    </div>
  );
}
