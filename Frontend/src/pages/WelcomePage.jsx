import { go } from "../App.jsx";
import { dashboardRouteForRole } from "../api.js";

export default function WelcomePage({ user }) {
  return (
    <main className="react-welcome">
      <div className="react-orb react-orb-one" />
      <div className="react-orb react-orb-two" />
      <div className="react-rings" />
      <div className="react-floor" />
      <section className="react-welcome-card">
        <div className="react-mark">+</div>
        <p className="react-brand-name">TICKORA</p>
        <h1>{user ? `Welcome back, ${user.name}` : "Book. Attend. Enjoy."}</h1>
        <p className="react-sub">
          {user
            ? `Signed in as ${user.email} (${user.role}).`
            : "Sign in or create an account to browse events, purchase tickets, or manage check-ins."}
        </p>
        <div style={{ display: "grid", gap: 10 }}>
          {user ? (
            <button type="button" className="react-login-button" onClick={() => go(dashboardRouteForRole(user.role))}>
              Open my dashboard
            </button>
          ) : (
            <button type="button" className="react-login-button" onClick={() => go("/auth")}>
              Sign in or Register
            </button>
          )}
          <button type="button" className="btn btn-secondary btn-block" onClick={() => go("/events")}>
            Browse events
          </button>
        </div>
        <button className="react-link-button" type="button" onClick={() => go("/hero")}>
          View overview
        </button>
      </section>
    </main>
  );
}
