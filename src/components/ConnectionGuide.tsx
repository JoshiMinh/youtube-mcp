import { CopyButton } from "./CopyButton";
import { Icon } from "./Icon";
import { Logo } from "./Logo";

export function ConnectionGuide({ origin }: { origin: string }) {
  const endpoint = `${origin}/mcp`;
  return (
    <section
      className="panel connection-guide"
      id="connect"
      aria-labelledby="connect-heading"
    >
      <div className="panel-heading">
        <h2 id="connect-heading">Connect your assistant</h2>
      </div>
      <div className="panel-body">
        <p className="muted">
          Add this endpoint using Streamable HTTP and OAuth. Hosted access is
          restricted to the owner.
        </p>
        <div className="connection-endpoint">
          <code>{endpoint}</code>
          <CopyButton text={endpoint} label="Copy MCP endpoint" />
        </div>
      </div>
      <details className="disclosure">
        <summary>
          <Logo name="openai" size={16} />
          ChatGPT
        </summary>
        <div className="disclosure-body">
          <ol>
            <li>
              On the web, add a custom MCP server in Plugins or workspace
              settings.
            </li>
            <li>
              Paste the endpoint and choose OAuth. Use the discovered CIMD
              option if offered.
            </li>
            <li>
              Sign in with the owner’s Google account and authorize the
              assistant.
            </li>
          </ol>
          <a
            className="text-link"
            href="https://developers.openai.com/api/docs/guides/custom-mcp-server"
          >
            ChatGPT setup guidance <Icon name="external" size={13} />
          </a>
        </div>
      </details>
      <details className="disclosure">
        <summary>
          <Logo name="claude" size={16} />
          Claude
        </summary>
        <div className="disclosure-body">
          <ol>
            <li>Open Settings, then Connectors, and add a custom connector.</li>
            <li>Enter a name and the endpoint. Use individual OAuth.</li>
            <li>Connect, sign in, and grant the permissions you want.</li>
          </ol>
          <a
            className="text-link"
            href="https://claude.com/docs/connectors/building/authentication"
          >
            Claude setup guidance <Icon name="external" size={13} />
          </a>
        </div>
      </details>
      <details className="disclosure">
        <summary>
          <Icon name="tools" size={16} />
          Coding agents
        </summary>
        <div className="disclosure-body">
          {(
            [
              [
                "Claude Code",
                `claude mcp add --transport http youtube ${endpoint}`,
              ],
              ["Codex CLI", `codex mcp add youtube --url ${endpoint}`],
              [
                "Cursor · ~/.cursor/mcp.json",
                `{"mcpServers":{"youtube":{"url":"${endpoint}"}}}`,
              ],
              [
                "VS Code · .vscode/mcp.json",
                `{"servers":{"youtube":{"type":"http","url":"${endpoint}"}}}`,
              ],
            ] as const
          ).map(([name, command]) => (
            <div className="agent-config" key={name}>
              <strong>{name}</strong>
              <code>{command}</code>
              <CopyButton text={command} label={`Copy ${name} configuration`} />
            </div>
          ))}
          <p>
            Merge JSON into your existing configuration, then sign in:{" "}
            <code>/mcp</code> in Claude Code or{" "}
            <code>codex mcp login youtube</code> in Codex.
          </p>
        </div>
      </details>
      <p className="panel-note">
        Connect YouTube in <a href="#credentials">Channels</a>, then ask “Show
        me my playlists”. The endpoint alone grants no account access.
      </p>
    </section>
  );
}
