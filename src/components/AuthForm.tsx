"use client";
import { createAuthClient } from "better-auth/react";
import { oauthProviderClient } from "@better-auth/oauth-provider/client";
import { useState } from "react";
import { Icon } from "./Icon";
import { Logo } from "./Logo";
const client = createAuthClient({ plugins: [oauthProviderClient()] });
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
        const r = await client.oauth2.consent({ accept: allow });
        if (r.error) throw new Error(r.error.message);
      } else {
        const r = await client.signIn.social({
          provider: "google",
          callbackURL: "/dashboard",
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
    <div className="auth-form">
      {!consent && (
        <label className="checkbox">
          <input
            type="checkbox"
            required
            form="sign-in-form"
            id="privacy-consent"
          />
          I agree to the <a href="/privacy">privacy policy</a> and{" "}
          <a href="/terms">terms</a>.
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
