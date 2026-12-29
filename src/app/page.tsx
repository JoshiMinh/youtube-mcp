import Link from "next/link";
import { Footer, Header } from "@/components/Shell";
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

const abilities: [IconName, string, string][] = [
  ["search", "Find anything", "Search videos, channels and playlists."],
  ["list", "Tidy your playlists", "Sort, merge and remove duplicates."],
  ["like", "Keep up with creators", "Manage likes and subscriptions."],
  ["comment", "Join the conversation", "Read comments and write replies."],
  ["chart", "Understand your channel", "Check views, watch time and growth."],
  ["shield", "Stay in control", "Approve deletions and bulk changes."],
];

export default function Home() {
  return (
    <div className="site landing">
      <Header />
      <main id="main" className="page">
        <section className="hero">
          <div className="hero-intro">
            <h1>
              <span>Your YouTube.</span> <span>Just ask.</span>
            </h1>
            <p className="hero-description">
              Find a video. Clean up a playlist. Check your channel. All from
              the agent you already use.
            </p>
          </div>
          <div className="hero-setup">
            <h2>Bring YouTube to your agent</h2>
            <SetupCopy origin={appUrl()} />
            <p className="setup-note">
              Copy, paste, then sign in with Google.{" "}
              <Link href="/account#connect">
                Manual setup <Icon name="arrow" size={14} />
              </Link>
            </p>
          </div>
          <ul className="clients" aria-label="Works with">
            <li className="clients-label">Works with</li>
            {clients.map(([logo, name]) => (
              <li key={name}>
                <Logo name={logo} size={18} />
                {name}
              </li>
            ))}
          </ul>
        </section>

        <section className="landing-section" aria-labelledby="demo-heading">
          <div className="section-heading">
            <h2 id="demo-heading">Watch it work</h2>
          </div>
          <DemoPlayer />
        </section>

        <section className="landing-section" aria-labelledby="abilities-heading">
          <div className="section-heading">
            <h2 id="abilities-heading">A little less clicking.</h2>
            <Link href="/tools" className="text-link">
              Explore all tools <Icon name="arrow" size={16} />
            </Link>
          </div>
          <ul className="ability-list">
            {abilities.map(([icon, title, body]) => (
              <li key={title}>
                <Icon name={icon} size={18} />
                <div>
                  <h3>{title}</h3>
                  <p>{body}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <div className="self-host">
          <Logo name="github" size={18} />
          <p>
            <strong>Open source. Yours to run.</strong> Hosted access is invite
            only, or self-host with your own Google project.
          </p>
          <Link href="/docs#self-host" className="text-link">
            Self-hosting guide <Icon name="arrow" size={16} />
          </Link>
        </div>
      </main>
      <Footer />
    </div>
  );
}
