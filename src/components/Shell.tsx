import Link from "next/link";
import { Navigation } from "./Navigation";
import { Icon, type IconName } from "./Icon";
import { Logo } from "./Logo";
export function Brand() {
  return (
    <Link href="/" className="brand" aria-label="YouTube MCP home">
      <Logo name="youtube" size={30} />
      <span>
        YouTube <b>MCP</b>
      </span>
    </Link>
  );
}
export function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="app-shell">
      <header className="masthead">
        <Brand />
        <span className="masthead-actions">
          <span className="tag">Invited pilot</span>
          <Link
            href="/dashboard"
            className="avatar"
            aria-label="Account dashboard"
          >
            YT
          </Link>
        </span>
      </header>
      <aside className="sidebar">
        <Navigation />
        <div className="sidebar-bottom">
          <span>Open source. Yours to run.</span>
          <a
            href="https://github.com/JoshiMinh/youtube-mcp"
            target="_blank"
            rel="noreferrer"
          >
            <Logo name="github" size={18} />
            View on GitHub
            <Icon name="external" size={13} />
          </a>
        </div>
      </aside>
      <div className="main-column">
        <main id="main" className="workspace-main">
          {children}
        </main>
        <footer className="app-footer">
          <span>
            Built on official YouTube APIs. Not affiliated with YouTube or
            Google.
          </span>
          <div>
            <Link href="/privacy">Privacy</Link>
            <Link href="/terms">Terms</Link>
            <Link href="/docs#support">Support</Link>
          </div>
        </footer>
      </div>
    </div>
  );
}
export function PageHeading({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="page-heading">
      <div>
        <h1>{title}</h1>
        <p className="muted">{description}</p>
      </div>
      {action}
    </div>
  );
}
export function EmptyState({
  icon = "link",
  title,
  children,
}: {
  icon?: IconName;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="empty-state">
      <span className="empty-icon">
        <Icon name={icon} size={27} />
      </span>
      <h3>{title}</h3>
      {children}
    </div>
  );
}
