"use client";
import { useState } from "react";
import { Icon } from "./Icon";
import { Logo } from "./Logo";
import { authClient } from "./auth-client";
export function AuthForm({
  enabled,
  consent = false,
}: {
  enabled: boolean;
  consent?: boolean;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const handle = async (allow = true) => {
    setBusy(true);
    setError("");
    try {
      if (consent) {
        const r = await authClient.oauth2.consent({ accept: allow });
        if (r.error) throw new Error(r.error.message);
      } else {
        const r = await authClient.signIn.social({
          provider: "google",
          callbackURL: "/account",
        });
        if (r.error) throw new Error(r.error.message);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to connect.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className={consent ? "auth-form consent" : "auth-form"}>
      {!consent && (
        <label className="checkbox">
          <input
            type="checkbox"
            required
            form="sign-in-form"
            id="privacy-consent"
          />
          {/* One flex item, so the sentence keeps normal word spacing. */}
          <span>
            I agree to the <a href="/privacy">privacy policy</a> and{" "}
            <a href="/terms">terms</a>.
          </span>
        </label>
      )}
      <form
        id="sign-in-form"
        onSubmit={(e) => {
          e.preventDefault();
          handle();
        }}
      >
        <button className="button primary" disabled={!enabled || busy}>
          {!consent && <Logo name="google" size={18} />}
          {busy
            ? "Connecting…"
            : consent
              ? "Allow this connection"
              : "Continue with Google"}
          {consent && <Icon name="arrow" size={17} />}
        </button>
      </form>
      {consent && (
        <button
          className="button secondary"
          disabled={!enabled || busy}
          onClick={() => handle(false)}
        >
          Decline
        </button>
      )}
      {error && (
        <p role="alert" className="error-text">
          {error}
        </p>
      )}
    </div>
  );
}
