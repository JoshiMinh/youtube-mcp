"use client";
import { useState } from "react";
import Link from "next/link";
import { authClient } from "./auth-client";

// The same person always gets the same colour behind their initial.
const hue = (text: string) =>
  [...text].reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) % 360, 0);

// Who is signed in: the Google photo, or a way to sign in.
export function Account() {
  const { data, isPending } = authClient.useSession();
  // A photo address that no longer loads falls back to the initial.
  const [broken, setBroken] = useState<string>();
  if (isPending) return <span className="avatar" aria-hidden="true" />;
  if (!data)
    return (
      <Link href="/sign-in" className="button secondary small">
        Sign in
      </Link>
    );
  const { name, email, image } = data.user;
  const photo = image && image !== broken ? image : null;
  return (
    <Link
      href="/account#credentials"
      className="avatar"
      title={`${name} (${email})`}
      aria-label={`Account: ${name}`}
      style={photo ? undefined : { background: `hsl(${hue(email)} 48% 40%)` }}
    >
      {photo ? (
        <img
          src={photo}
          alt=""
          width={32}
          height={32}
          referrerPolicy="no-referrer"
          onError={() => setBroken(photo)}
          // It can fail before React is listening.
          ref={(el) => {
            if (el?.complete && !el.naturalWidth) setBroken(photo);
          }}
        />
      ) : (
        (name || email).charAt(0).toUpperCase()
      )}
    </Link>
  );
}
