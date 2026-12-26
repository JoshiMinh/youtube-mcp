import Link from "next/link";
import { Brand } from "@/components/Shell";
import { Icon, type IconName } from "@/components/Icon";
import { Logo, type LogoName } from "@/components/Logo";
import { SetupCopy } from "@/components/SetupCopy";
import { DemoPlayer } from "@/components/DemoPlayer";
import { appUrl } from "@/server/config";

// The copyable URL must reflect the running deployment, not the build.
export const dynamic = "force-dynamic";

const clients: [LogoName, string][] = [
  ["claude", "Claude"],
  ["openai", "ChatGPT"],
  ["cursor", "Cursor"],
  ["copilot", "GitHub Copilot"],
  ["mcp", "Any MCP client"],
];

const abilities: [IconName, string, string, string][] = [
  [
    "search",
    "Search and discover",
    "Videos, channels and playlists, with their details.",
    "Read only",
  ],
  [
    "list",
    "Playlist cleanup",
    "Sort, merge and remove duplicates, with a preview first.",
    "Preview first",
  ],
  [
    "like",
    "Likes and subscriptions",
    "Rate videos and follow or unfollow channels.",
    "On request",
  ],
  [
    "comment",
    "Comments",
    "Read threads and write replies on your behalf.",
    "You approve",
  ],
  [
    "chart",
    "Channel analytics",
    "Views, watch time and subscribers for your own channel.",
    "Your channel",
  ],
  [
    "shield",
    "Approvals",
    "Deletions and bulk changes wait for you in the dashboard.",
    "You decide",
  ],
];

export default function Home() {
  return (
    <div className="landing">
      <header className="masthead">
        <Brand />
        <nav aria-label="Website navigation" className="masthead-nav">
          <Link href="/tools">Tools</Link>
          <Link href="/docs">Docs</Link>
          <a href="https://github.com/JoshiMinh/youtube-mcp">
            <Logo name="github" size={18} />
            <span>GitHub</span>
          </a>
        </nav>
        <Link href="/dashboard" className="button secondary small">
          Open dashboard
        </Link>
      </header>
      <main id="main">
        <section className="hero">
          <h1>
            <span>Your YouTube.</span> <span>Now your agent can use it.</span>
          </h1>
          <p>
            Search videos, clean up playlists and run your channel by asking.
            Risky changes wait for your approval.
          </p>
          <SetupCopy origin={appUrl()} />
          <ul className="clients" aria-label="Works with">
            {clients.map(([logo, name]) => (
              <li key={name}>
                <Logo name={logo} size={18} />
                {name}
              </li>
            ))}
          </ul>
        </section>

        <section className="band" aria-labelledby="demo-heading">
          <div className="band-heading">
            <h2 id="demo-heading">Watch it work</h2>
          </div>
          <DemoPlayer />
        </section>

        <section className="band" aria-labelledby="abilities-heading">
          <div className="band-heading">
            <h2 id="abilities-heading">What your agent can do</h2>
            <Link href="/tools" className="text-link">
              See every tool
            </Link>
          </div>
          <div className="shelf">
            {abilities.map(([icon, title, body, badge], i) => (
              <Link href="/tools" className="card" key={title}>
                <span className={`thumb thumb-${(i % 6) + 1}`}>
                  <Icon name={icon} size={44} />
                  <span className="duration">{badge}</span>
                </span>
                <h3>{title}</h3>
                <p>{body}</p>
              </Link>
            ))}
          </div>
        </section>

        <section className="band" aria-labelledby="start-heading">
          <div className="band-heading">
            <h2 id="start-heading">Set it up in three steps</h2>
          </div>
          <ol className="steps">
            <li>
              <h3>Paste into your agent</h3>
              <p>
                Copy the line at the top. Your agent reads the{" "}
                <a href="/setup.md">setup guide</a> and adds the connector.
              </p>
            </li>
            <li>
              <h3>Sign in with Google</h3>
              <p>
                Approve the connection in your browser and pick what it may do.
                Your agent never sees your Google tokens.
              </p>
            </li>
            <li>
              <h3>Ask for something</h3>
              <p>
                Try “Show me my playlists”. Hosted access is invite only for
                now.
              </p>
            </li>
          </ol>
        </section>

        <section className="band">
          <div className="self-host">
            <Logo name="github" size={40} />
            <div>
              <h2>Run your own copy</h2>
              <p>
                Open source. Deploy it with your own Google project. No built-in
                model and no subscription.
              </p>
            </div>
            <Link href="/docs#self-host" className="button secondary">
              Self-hosting guide
            </Link>
          </div>
        </section>
      </main>
      <footer className="landing-footer">
        <span>
          Independent project. Not affiliated with or endorsed by YouTube,
          Google, Anthropic or OpenAI. Logos belong to their owners.
        </span>
        <div>
          <Link href="/privacy">Privacy</Link>
          <Link href="/terms">Terms</Link>
        </div>
      </footer>
    </div>
  );
}
