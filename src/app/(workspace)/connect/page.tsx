import Link from "next/link";
import { PageHeading } from "@/components/Shell";
import { CopyButton } from "@/components/CopyButton";
import { Icon } from "@/components/Icon";
import { Logo, type LogoName } from "@/components/Logo";
import { appUrl } from "@/server/config";
export const dynamic = "force-dynamic";
export default function Connect() {
  const endpoint = `${appUrl()}/mcp`;
  return (
    <>
      <PageHeading
        title="Make the connection."
        description="Bring your YouTube into the conversation. No directory listing required."
      />
      <section className="endpoint-panel">
        <h2>Your MCP endpoint</h2>
        <div className="endpoint-row">
          <code>{endpoint}</code>
          <CopyButton text={endpoint} />
        </div>
        <div className="endpoint-details">
          <span>
            <Icon name="check" size={14} />
            Streamable HTTP
          </span>
          <span>
            <Icon name="shield" size={14} />
            OAuth per user
          </span>
          <span>Works across compatible clients</span>
        </div>
      </section>
      <div className="connector-grid">
        {[
          [
            "ChatGPT",
            "openai",
            "Open ChatGPT on the web and find the custom MCP server option in Plugins or workspace settings.",
            "Paste the server URL above, choose OAuth, and create your custom connection.",
            "Install the connection, sign in with your invited account, and approve the connector permissions.",
            "https://developers.openai.com/api/docs/guides/custom-mcp-server",
          ],
          [
            "Claude",
            "claude",
            "Open Settings → Connectors and choose to add a custom connector.",
            "Enter a name and paste the server URL above. Use individual OAuth authentication.",
            "Connect, sign in, and grant only the tool permissions you want your assistant to use.",
            "https://claude.com/docs/connectors/building/authentication",
          ],
        ].map(([title, logo, a, b, c, url]) => (
          <section className="panel connector-card" key={title}>
            <div className="connector-title">
              <Logo name={logo as LogoName} size={24} />
              <h2>{title}</h2>
            </div>
            <ol>
              <li>{a}</li>
              <li>{b}</li>
              <li>{c}</li>
            </ol>
            <a
              href={url}
              className="text-link"
              target="_blank"
              rel="noreferrer"
            >
              Official setup guidance
              <Icon name="external" size={15} />
            </a>
          </section>
        ))}
      </div>
      <section className="panel padded">
        <h2>Coding agents</h2>
        {(
          [
            [
              "claude",
              "Claude Code",
              `claude mcp add --transport http youtube ${endpoint}`,
            ],
            ["openai", "Codex CLI", `codex mcp add youtube --url ${endpoint}`],
            [
              "cursor",
              "Cursor (~/.cursor/mcp.json)",
              `{"mcpServers":{"youtube":{"url":"${endpoint}"}}}`,
            ],
            [
              "copilot",
              "VS Code (.vscode/mcp.json)",
              `{"servers":{"youtube":{"type":"http","url":"${endpoint}"}}}`,
            ],
          ] as const
        ).map(([logo, name, command]) => (
          <div className="command" key={name}>
            <Logo name={logo} size={22} />
            <div>
              <strong>{name}</strong>
              <code>{command}</code>
            </div>
            <CopyButton text={command} />
          </div>
        ))}
      </section>
      <section className="panel padded">
        <h2>Start with something simple.</h2>
        <p className="muted">Once connected, try this read-only request:</p>
        <div className="sample-prompt">
          “Use YouTube MCP to show my connected channels and list my playlists.”
        </div>
        <p className="muted">
          Your assistant should call <code>youtube_get_connection_status</code>{" "}
          first. Copying the endpoint does not grant access to your Google
          account.
        </p>
      </section>
      <div className="notice subtle">
        <Icon name="book" />
        <div>
          <strong>Using another MCP client?</strong>
          <p>
            Choose Streamable HTTP and OAuth. Support for custom connections
            depends on your client, plan, and workspace policies.{" "}
            <Link href="/docs#connectors">Read the complete guide →</Link>
          </p>
        </div>
      </div>
    </>
  );
}
