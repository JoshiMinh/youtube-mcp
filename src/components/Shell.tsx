import Link from "next/link";
import { Navigation } from "./Navigation";
import { Logo } from "./Logo";
import { Account } from "./Account";

const repository = "https://github.com/JoshiMinh/youtube-mcp";

export function Brand() {
  return (
    <Link href="/" className="brand" aria-label="YouTube MCP home">
      <Logo name="youtube" size={28} />
      <span>
        YouTube <b>MCP</b>
      </span>
    </Link>
  );
}

export function Header() {
  return (
    <header className="masthead">
      <div className="masthead-inner">
        <Brand />
        <Navigation />
        <div className="masthead-actions">
          <a href={repository} className="repo-link" aria-label="GitHub">
            <Logo name="github" size={18} />
            <span>GitHub</span>
          </a>
          <Account />
        </div>
      </div>
    </header>
  );
}

const footerColumns = [
  {
    title: "Product",
    links: [
      ["Account", "/account"],
      ["Connect an assistant", "/account#connect"],
      ["Tools", "/tools"],
      ["Docs", "/docs"],
    ],
  },
  {
    title: "Open source",
    links: [
      ["GitHub repository", repository],
      ["Self-hosting guide", "/docs#self-host"],
      ["Setup file for agents", "/setup.md"],
      ["Report an issue", `${repository}/issues`],
    ],
  },
  {
    title: "Privacy and terms",
    links: [
      ["Privacy", "/privacy"],
      ["Terms", "/terms"],
      ["YouTube Terms of Service", "https://www.youtube.com/t/terms"],
      ["Google Privacy Policy", "https://policies.google.com/privacy"],
      ["Remove Google access", "https://myaccount.google.com/permissions"],
    ],
  },
];

export function Footer() {
  return (
    <footer className="site-footer">
      <div className="footer-inner">
        <div className="footer-about">
          <Brand />
          <p>
            Connect your YouTube account to the assistant you already use, over
            MCP. Search, tidy playlists and check your channel, with your
            approval before deletions and bulk changes.
          </p>
          <p>
            Hosted access is invite only.{" "}
            <Link href="/docs#support">Get support</Link>
          </p>
        </div>
        <nav aria-label="Footer" className="footer-links">
          {footerColumns.map((column) => (
            <div key={column.title}>
              <h2>{column.title}</h2>
              <ul>
                {column.links.map(([label, href]) => (
                  <li key={label}>
                    {href.startsWith("/") && !href.endsWith(".md") ? (
                      <Link href={href}>{label}</Link>
                    ) : (
                      <a href={href}>{label}</a>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
        <div className="footer-legal">
          <p>
            Independent project. Not affiliated with or endorsed by YouTube,
            Google, Anthropic or OpenAI. Logos belong to their owners.
          </p>
          <a href={`${repository}/blob/main/LICENSE`}>MIT License</a>
        </div>
      </div>
    </footer>
  );
}

export function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="site">
      <Header />
      <main id="main" className="page">
        {children}
      </main>
      <Footer />
    </div>
  );
}

export function PageHeading({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="page-heading">
      <h1>{title}</h1>
      {description && <p>{description}</p>}
      {action}
    </div>
  );
}
