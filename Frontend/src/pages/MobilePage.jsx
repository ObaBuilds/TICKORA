export default function MobilePage() {
  return (
    <main className="container">
      <h2>Mobile responsive</h2>
      <p className="muted">TICKORA mobile flows at a glance</p>
      <div className="phones">
        <div className="phone-wrap">
          <div className="phone">
            <div className="top">
              <span className="logo">TICKORA</span>
              <span>☰</span>
            </div>
            <h2>Make every moment an event.</h2>
            <div className="thumb big">+</div>
            <b>Popular events</b>
            <div className="card" style={{ marginTop: 10 }}>
              Live Concert Series
            </div>
          </div>
          Home
        </div>
        <div className="phone-wrap">
          <div className="phone">
            <div className="top">
              <span>My Tickets</span>
              <span>⋯</span>
            </div>
            <div className="card">
              <b>Live Concert Series</b>
              <div className="qr" />
            </div>
          </div>
          My Tickets
        </div>
        <div className="phone-wrap">
          <div className="phone">
            <div className="avatar">TK</div>
            <h3 style={{ marginTop: 12 }}>TICKORA Member</h3>
            <ul className="menu">
              <li>Dashboard</li>
              <li>My tickets</li>
              <li>Bookings</li>
              <li>Settings</li>
            </ul>
          </div>
          Profile menu
        </div>
      </div>
    </main>
  );
}
