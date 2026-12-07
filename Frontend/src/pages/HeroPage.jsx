import { go } from "../App.jsx";
import { dashboardRouteForRole } from "../api.js";

export default function HeroPage({ user }) {
  return (
    <div className="splash">
      <header className="nav">
        <button className="logo react-text-button" onClick={() => go("/hero")}>TICKORA</button>
        <ul>
          <li><button className="react-nav-button" onClick={() => go("/hero")}>Home</button></li>
          <li><button className="react-nav-button" onClick={() => go("/events")}>Events</button></li>
          <li><button className="react-nav-button" onClick={() => go("/design-system")}>Design</button></li>
          <li>
            {user ? (
              <button className="btn btn-primary btn-pill" onClick={() => go(dashboardRouteForRole(user.role))}>
                Dashboard
              </button>
            ) : (
              <button className="btn btn-primary btn-pill" onClick={() => go("/auth")}>
                Sign in
              </button>
            )}
          </li>
        </ul>
      </header>
      <main>
        <div className="big-plus">+</div>
        <h1>TICKORA</h1>
        <p>Book. Attend. Enjoy.</p>
        <p className="muted">Your next unforgettable moment is just a click away.</p>
        <button
          className="btn btn-primary btn-pill"
          onClick={() => go(user ? "/events" : "/auth")}
        >
          {user ? "Browse events" : "Get started"}
        </button>
      </main>
      <div className="dots"><button className="on" /><button /><button /><button /><button /></div>
    </div>
  );
}
