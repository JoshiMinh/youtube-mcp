import Link from "next/link";
import { Navigation } from "./Navigation";
import { ThemeToggle } from "./ThemeToggle";
import { Icon } from "./Icon";
export function Brand() {
  return (
    <Link href="/" className="brand" aria-label="YouTube MCP home">
      <span className="brand-mark">
        <Icon name="play" size={23} />
      </span>
      <span>
        YouTube <b>MCP</b>
      </span>
    </Link>
  );
}
export function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <Brand />
        <div className="workspace-label">YOUR WORKSPACE</div>
        <Navigation />
        <div className="sidebar-bottom">
          <span className="open-source">
            <span className="status-dot" />
            Open source. Yours to run.
          </span>
          <a
            href="https://github.com/JoshiMinh/youtube-mcp"
            target="_blank"
            rel="noreferrer"
          >
            <Icon name="github" size={17} />
            View on GitHub
            <Icon name="external" size={13} />
          </a>
        </div>
      </aside>
      <div className="main-column">
        <header className="app-topbar">
          <span className="topbar-label">Your YouTube, connected.</span>
          <div className="topbar-actions">
            <span className="tag">INVITED PILOT</span>
            <ThemeToggle />
            <Link
              href="/dashboard"
              className="avatar"
              aria-label="Account dashboard"
            >
              YT
            </Link>
          </div>
        </header>
        <main id="main" className="workspace-main">
          {children}
        </main>
        <footer className="app-footer">
          <span>Built on official YouTube APIs.</span>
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
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow?: string;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="page-heading">
      <div>
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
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
  icon?: string;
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
