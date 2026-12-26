"use client";
import { useState } from "react";
import { Icon } from "./Icon";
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
  return (
    <>
      <div className="directory-controls">
        <label className="search-field">
          <Icon name="search" />
          <input
            type="search"
            placeholder="Find a tool, action, or capability…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search tool directory"
          />
        </label>
        <div className="filter-tabs" aria-label="Tool type">
          {["all", "read", "write"].map((f) => (
            <button
              aria-pressed={filter === f}
              className={filter === f ? "selected" : ""}
              key={f}
              onClick={() => setFilter(f)}
            >
              {f === "all" ? "All tools" : f === "read" ? "Read" : "Write"}
            </button>
          ))}
        </div>
      </div>
      <p className="result-count" aria-live="polite">
        {matches.length} tools · Generated from the MCP registry
      </p>
      <div className="tool-list">
        {matches.map((t) => (
          <article className="tool-row" key={t.name}>
            <span className={`tool-icon ${t.write ? "write" : ""}`}>
              <Icon name={t.write ? "tools" : "search"} />
            </span>
            <div>
              <div className="tool-title">
                <h2>{t.title}</h2>
                <span className="tag">{t.write ? "Write" : "Read only"}</span>
                {t.destructive && (
                  <span className="tag warning">Sensitive</span>
                )}
              </div>
              <code>{t.name}</code>
              <p>{t.description}</p>
              <small>
                Requires <code>{t.scope}</code>
              </small>
            </div>
          </article>
        ))}
      </div>
      {!matches.length && (
        <div className="empty-state">
          <h2>No matching tools.</h2>
          <p>Try a different search or choose All tools.</p>
        </div>
      )}
    </>
  );
}
