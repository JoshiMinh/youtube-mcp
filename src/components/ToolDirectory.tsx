"use client";
import { useState } from "react";
import { Icon } from "./Icon";

// First match wins, so "playlist" is checked before the broader words.
const rules: [string, RegExp][] = [
  ["Approvals and jobs", /_(operation|job)$/],
  ["Music", /music/],
  ["Playlists", /playlist/],
  ["Comments", /comment/],
  ["Subscriptions", /subscription/],
  ["Videos and channels", /search|video|channels/],
  ["Account", /./],
];
const groupOf = (name: string) => rules.find(([, rule]) => rule.test(name))![0];
// The order shown on the page, which differs from the matching order.
const groups = [
  "Playlists",
  "Music",
  "Videos and channels",
  "Comments",
  "Subscriptions",
  "Account",
  "Approvals and jobs",
];
const anchor = (group: string) => group.toLowerCase().replaceAll(" ", "-");

export function ToolDirectory({
  tools,
}: {
  tools: {
    name: string;
    title: string;
    description: string;
    write: boolean;
    scope: string;
    destructive: boolean;
  }[];
}) {
  const [query, setQuery] = useState(""),
    [filter, setFilter] = useState("all");
  const matches = tools.filter(
    (t) =>
      (filter === "all" || (filter === "read" ? !t.write : t.write)) &&
      `${t.name} ${t.title} ${t.description}`
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  const shown = groups
    .map((group) => ({
      group,
      members: matches.filter((t) => groupOf(t.name) === group),
    }))
    .filter(({ members }) => members.length);
  return (
    <>
      <div className="directory-controls">
        <label className="search-field">
          <Icon name="search" size={18} />
          <input
            type="search"
            placeholder="Find a tool, action, or capability…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search tool directory"
          />
        </label>
        <div className="chips" role="group" aria-label="Tool type">
          {["all", "read", "write"].map((f) => (
            <button
              type="button"
              className="chip"
              aria-pressed={filter === f}
              key={f}
              onClick={() => setFilter(f)}
            >
              {f === "all" ? "All tools" : f === "read" ? "Read" : "Write"}
            </button>
          ))}
        </div>
        <span className="result-count" aria-live="polite">
          {matches.length} tools
        </span>
      </div>
      {shown.length ? (
        <div className="directory">
          <nav className="directory-index" aria-label="Tool categories">
            {shown.map(({ group, members }) => (
              <a href={`#${anchor(group)}`} key={group}>
                {group}
                <span>{members.length}</span>
              </a>
            ))}
          </nav>
          <div>
            {shown.map(({ group, members }) => (
              <section
                className="tool-group"
                id={anchor(group)}
                key={group}
                aria-label={group}
              >
                <h2>{group}</h2>
                <ul className="rows">
                  {members.map((t) => (
                    <li className="tool-row" key={t.name}>
                      <div>
                        <h3>{t.title}</h3>
                        <p>{t.description}</p>
                        <code>{t.name}</code>
                      </div>
                      <span className="tag">{t.scope}</span>
                      {t.destructive && (
                        <span className="tag warning">Sensitive</span>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </div>
      ) : (
        <div className="panel panel-empty">
          <h2>No matching tools.</h2>
          <p>Try a different search or choose All tools.</p>
        </div>
      )}
    </>
  );
}
