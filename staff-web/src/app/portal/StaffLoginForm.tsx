"use client";
import { FormEvent, useState } from "react";

export function StaffLoginForm({ privatePortal = false }: { privatePortal?: boolean }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/v1/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const value = await res.json();
      if (!res.ok) throw new Error(value.error?.message || "Could not sign in.");
      if (!["admin", "staff", "finance", "teacher"].includes(value.data.user.role)) {
        setError("This portal is reserved for authorized mosque staff.");
        return;
      }
      if (value.data.user.mfaRequired) {
        window.location.assign("/mfa");
        return;
      }
      window.location.assign(
        value.data.user.role === "finance"
          ? "/admin/finance"
          : value.data.user.role === "teacher"
            ? "/admin/schoolwork"
            : value.data.user.role === "staff"
              ? "/staff"
              : "/admin"
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Network unavailable.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-shell">
      <section className="panel narrow">
        <div className="brand" style={{ gap: 14 }}>
          <img
            src="/images/crescent-orb.png"
            width={48}
            height={48}
            alt=""
            style={{ width: 48, height: 48, borderRadius: 15, border: "1px solid rgba(255,255,255,0.45)" }}
          />
          <span>Masjid Community</span>
        </div>
        <div className="section">
          <p className="eyebrow">
            {privatePortal ? "RESTRICTED · AUTHORIZED STAFF ONLY" : "AZURE SANCTUARY · STAFF"}
          </p>
          <h1>Welcome back.</h1>
          <p className="small">
            Your community, thoughtfully connected. Sign in with your authorized staff account.
          </p>
        </div>
        <form className="form" onSubmit={submit}>
          <div className="field">
            <label htmlFor="email">Email address</label>
            <input
              id="email"
              type="email"
              required
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="password">Password</label>
            <input
              id="password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          <button className="primary" type="submit" disabled={busy}>
            {busy ? "Signing in…" : "Sign in to portal"}
          </button>
        </form>
        <a href="/reset-password">Forgot password?</a>
        <p className="small section">
          <a href="/visit">Visit the public mosque website</a> to view published prayer times,
          official notices, and gatherings without signing in, or{" "}
          <a href="/download">open the mobile app &amp; QR code</a>. No sample schedule or payment
          data is presented as real.
        </p>
      </section>
    </main>
  );
}
