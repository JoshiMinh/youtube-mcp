import Link from "next/link";
import { Icon } from "./Icon";
export function SetupNotice() {
  return (
    <div className="notice">
      <Icon name="key" />
      <div>
        <strong>This instance is waiting for setup.</strong>
        <p>
          The operator needs to connect Cloud Firestore and configure Google
          OAuth.{" "}
          <Link href="/docs#setup">
            View setup instructions <span aria-hidden="true">→</span>
          </Link>
        </p>
      </div>
    </div>
  );
}
