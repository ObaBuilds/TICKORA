import { useState } from "react";
import { go } from "../App.jsx";
import { dashboardRouteForRole, login, register } from "../api.js";

export default function AuthPage({ user, onAuthenticated, onLogout }) {
  const [mode, setMode] = useState("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("attendee");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const result =
        mode === "register"
          ? await register({ name, email, password, role })
          : await login({ email, password });
      onAuthenticated(result);
    } catch (err) {
      setError(err.message || "Authentication failed.");
    } finally {
      setBusy(false);
    }
  }

  function switchMode(nextMode) {
    setMode(nextMode);
    setError("");
  }

  return (
    <main className="react-auth-page">
      <section className="react-auth-visual">
        <button className="react-brand" type="button" onClick={() => go("/events")}>
          <span className="react-brand-mark" />
          TICKORA
        </button>
        <div className="react-auth-copy">
          <p className="react-eyebrow">Your next event</p>
          <h1>Book. Attend. Enjoy.</h1>
          <p>Discover amazing events and create unforgettable memories with TICKORA.</p>
        </div>
        <div className="react-crowd" />
      </section>

      <section className="react-auth-panel">
        <form className="react-auth-form" onSubmit={submit}>
          <div className="react-form-header">
            <p className="react-eyebrow">{mode === "register" ? "Get started" : "Welcome back"}</p>
            <h2>{mode === "register" ? "Create your TICKORA account" : "Sign in to TICKORA"}</h2>
            <p>Access your tickets, bookings and events.</p>
          </div>

          {user && (
            <div className="react-inline-notice">
              <span>
                Signed in as <strong>{user.name}</strong> ({user.role})
              </span>
              <div className="react-inline-actions">
                <button type="button" className="react-link-inline" onClick={() => go(dashboardRouteForRole(user.role))}>
                  Go to dashboard
                </button>
                <button type="button" className="react-link-inline" onClick={onLogout}>
                  Sign out
                </button>
              </div>
            </div>
          )}

          <div className="react-auth-tabs">
            <button className={mode === "login" ? "active" : ""} type="button" onClick={() => switchMode("login")}>
              Login
            </button>
            <button className={mode === "register" ? "active" : ""} type="button" onClick={() => switchMode("register")}>
              Register
            </button>
          </div>

          {mode === "register" && (
            <>
              <label htmlFor="auth-name">Full name</label>
              <input
                id="auth-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your full name"
                minLength={2}
                required
              />

              <label htmlFor="auth-role">Account role</label>
              <select
                id="auth-role"
                className="react-select"
                value={role}
                onChange={(e) => setRole(e.target.value)}
              >
                <option value="attendee">Attendee — browse, book and view tickets</option>
                <option value="organizer">Organizer — create events and track sales</option>
                <option value="staff">Staff — scan and check in tickets</option>
              </select>
            </>
          )}

          <label htmlFor="auth-email">Email</label>
          <input
            id="auth-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            required
          />

          <label htmlFor="auth-password">Password</label>
          <div className="react-password-field">
            <input
              id="auth-password"
              type={showPassword ? "text" : "password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={mode === "register" ? "At least 8 characters" : "••••••••"}
              minLength={8}
              required
            />
            <button
              type="button"
              aria-label={showPassword ? "Hide password" : "Show password"}
              onClick={() => setShowPassword((value) => !value)}
            >
              {showPassword ? "◉" : "◌"}
            </button>
          </div>

          {error && (
            <p className="react-error" role="alert">
              {error}
            </p>
          )}

          <button className="react-login-button" type="submit" disabled={busy}>
            {busy ? (mode === "register" ? "Creating account…" : "Signing in…") : mode === "register" ? "Create account" : "Login"}
          </button>

          <p className="react-register-text">
            {mode === "login" ? (
              <>
                Don&apos;t have an account?{" "}
                <button type="button" onClick={() => switchMode("register")}>
                  Create one
                </button>
              </>
            ) : (
              <>
                Already have an account?{" "}
                <button type="button" onClick={() => switchMode("login")}>
                  Sign in
                </button>
              </>
            )}
          </p>
        </form>
      </section>
    </main>
  );
}
