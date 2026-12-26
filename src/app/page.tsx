import Link from "next/link";
import { Brand } from "@/components/Shell";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Icon } from "@/components/Icon";
export default function Home() {
  return (
    <div className="landing">
      <header className="landing-header">
        <Brand />
        <nav aria-label="Website navigation">
          <Link href="/tools">Tools</Link>
          <Link href="/docs">Docs</Link>
          <a href="https://github.com/JoshiMinh/youtube-mcp">
            GitHub <Icon name="external" size={13} />
          </a>
        </nav>
        <div className="topbar-actions">
          <ThemeToggle />
          <Link href="/dashboard" className="button secondary small">
            Open dashboard
            <Icon name="arrow" size={16} />
          </Link>
        </div>
      </header>
      <main id="main">
        <section className="hero">
          <div className="hero-copy">
            <span className="pill">
              <span className="status-dot" />
              OPEN SOURCE · BUILT FOR MCP
            </span>
            <h1>
              Your YouTube.
              <br />A little more
              <br />
              <span>connected.</span>
            </h1>
            <p>
              Let your assistant find the good stuff, bring order to your
              playlists, and work with your YouTube. You stay in control.
            </p>
            <div className="hero-actions">
              <Link href="/connect" className="button primary">
                Connect your assistant
                <Icon name="arrow" size={18} />
              </Link>
              <Link href="/tools" className="text-link">
                Explore the tools
              </Link>
            </div>
            <div className="hero-footnote">
              <Icon name="shield" size={15} />
              Google OAuth. Your account. Your permissions.
            </div>
          </div>
          <div
            className="hero-visual"
            aria-label="Illustration of an assistant proposing playlist organization"
          >
            <div className="visual-top">
              <span className="mini-brand">
                <Icon name="play" size={14} />
                YOUR LIBRARY, WITH LESS FRICTION
              </span>
              <span className="preview-label">Example workflow</span>
            </div>
            <div className="visual-playlists">
              <div className="playlist-cover cover-red">
                <Icon name="list" size={44} />
                <span>
                  THINGS TO
                  <br />
                  COME BACK TO.
                </span>
                <small>YOUR NEXT GREAT WATCH</small>
              </div>
              <div className="playlist-preview">
                <span className="eyebrow">A LITTLE LESS SCROLLING</span>
                <h3>
                  Make room for
                  <br />
                  what matters.
                </h3>
                <div className="sample-row">
                  <span className="sample-thumb thumb-one" />
                  <span>
                    Ideas worth keeping<small>Research & inspiration</small>
                  </span>
                  <Icon name="list" size={16} />
                </div>
                <div className="sample-row">
                  <span className="sample-thumb thumb-two" />
                  <span>
                    A fresh perspective<small>Learning & discovery</small>
                  </span>
                  <Icon name="list" size={16} />
                </div>
              </div>
            </div>
            <div className="prompt-example">
              <span className="assistant-spark">✳</span>
              <p>“Merge my learning playlists and remove duplicates.”</p>
            </div>
            <div className="approval-example">
              <span className="approval-icon">
                <Icon name="shield" size={20} />
              </span>
              <div>
                <strong>A plan before the changes.</strong>
                <small>Review the preview. Approve when you’re ready.</small>
              </div>
              <span className="tag">YOU DECIDE</span>
            </div>
          </div>
        </section>
        <section className="compatibility">
          <span>ONE CONNECTION. YOUR CHOICE OF ASSISTANT.</span>
          <div>
            <b>ChatGPT</b>
            <span className="separator" />
            <b>Claude</b>
            <span className="separator" />
            <b className="muted">Any compatible MCP client</b>
          </div>
        </section>
        <section className="feature-section">
          <div className="section-heading">
            <p className="eyebrow">FROM FINDING TO DOING</p>
            <h2>
              A better way to work
              <br />
              with your YouTube.
            </h2>
            <Link href="/tools" className="text-link">
              See the full tool directory
              <Icon name="arrow" size={17} />
            </Link>
          </div>
          <div className="feature-grid">
            {[
              [
                "search",
                "Find your next rabbit hole.",
                "Search videos, channels, and playlists. Get the details without the detour.",
              ],
              [
                "list",
                "Give your playlists a reset.",
                "Sort, merge, and deduplicate with a clear preview and saved progress.",
              ],
              [
                "shield",
                "Stay in the driver’s seat.",
                "Choose permissions. Review sensitive changes. Disconnect whenever you want.",
              ],
            ].map(([icon, title, body]) => (
              <article key={title}>
                <span className="feature-icon">
                  <Icon name={icon} size={24} />
                </span>
                <h3>{title}</h3>
                <p>{body}</p>
              </article>
            ))}
          </div>
        </section>
        <section className="self-host-band">
          <div>
            <span className="eyebrow">YOUR TOOLS. YOUR INFRASTRUCTURE.</span>
            <h2>Open by design.</h2>
            <p>
              Use the invited hosted pilot, or deploy your own instance with
              your Google credentials. No built-in LLM. No subscription.
            </p>
          </div>
          <Link href="/docs#self-host" className="button secondary">
            Self-host YouTube MCP
            <Icon name="external" size={17} />
          </Link>
        </section>
      </main>
      <footer className="landing-footer">
        <Brand />
        <span>Independent project. Not affiliated with YouTube or Google.</span>
        <div>
          <Link href="/privacy">Privacy</Link>
          <Link href="/terms">Terms</Link>
        </div>
      </footer>
    </div>
  );
}
