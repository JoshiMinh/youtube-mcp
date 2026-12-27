"use client";
import Link from "next/link";
import { authClient } from "./auth-client";

// Who is signed in: the Google photo, or a way to sign in.
export function Account() {
  const { data, isPending } = authClient.useSession();
  if (isPending) return <span className="avatar" aria-hidden="true" />;
  if (!data)
    return (
      <Link href="/sign-in" className="button secondary small">
        Sign in
      </Link>
    );
  const { name, email, image } = data.user;
  return (
    <Link
      href="/credentials"
      className="avatar"
      title={`${name} (${email})`}
      aria-label={`Account: ${name}`}
    >
      {image ? (
        <img
          src={image}
          alt=""
          width={32}
          height={32}
          referrerPolicy="no-referrer"
        />
      ) : (
        name.charAt(0).toUpperCase()
      )}
    </Link>
  );
}
