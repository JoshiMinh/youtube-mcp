import Link from "next/link";
import { Shell } from "@/components/Shell";
export default function NotFound() {
  return (
    <Shell>
      <div className="message">
        <h1>Nothing here to open</h1>
        <p className="muted">
          This page or operation may have expired, or it belongs to another
          account.
        </p>
        <Link href="/account" className="button primary">
          Back to account
        </Link>
      </div>
    </Shell>
  );
}
