import Link from "next/link";
import { Icon } from "./Icon";
export function SetupNotice({ id }: { id?: string }) {
  return (
    <div className="notice" id={id}>
      <Icon name="key" size={18} />
      <div>
        <strong>This instance is waiting for setup.</strong>
        <p>
          The operator needs to connect Cloud Firestore and configure Google
          OAuth. <Link href="/docs#setup">View setup instructions</Link>
        </p>
      </div>
    </div>
  );
}
