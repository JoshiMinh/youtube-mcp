import Link from "next/link";
import { Shell, PageHeading } from "@/components/Shell";
export default function NotFound() {
  return (
    <Shell>
      <PageHeading
        title="Nothing here to open."
        description="This page or operation may have expired, or it belongs to another account."
      />
      <Link href="/dashboard" className="button primary">
        Back to dashboard
      </Link>
    </Shell>
  );
}
