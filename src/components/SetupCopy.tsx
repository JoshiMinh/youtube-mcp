"use client";
import { useEffect, useRef, useState } from "react";
import { Icon } from "./Icon";

export function SetupCopy({ origin }: { origin: string }) {
  const options = [
    {
      id: "agent",
      label: "Paste to your agent",
      text: `Set up the YouTube MCP connector for me by following ${origin}/setup.md`,
    },
    {
      id: "claude",
      label: "Claude Code",
      text: `claude mcp add --transport http youtube ${origin}/mcp`,
    },
    { id: "url", label: "MCP URL", text: `${origin}/mcp` },
  ];
  const [selected, setSelected] = useState(options[0].id);
  const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle");
  const field = useRef<HTMLElement>(null);
  const current = options.find((o) => o.id === selected)!;

  useEffect(() => {
    if (status === "idle") return;
    const timer = setTimeout(() => setStatus("idle"), 3000);
    return () => clearTimeout(timer);
  }, [status]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(current.text);
      setStatus("copied");
    } catch {
      // Clipboard access can be blocked; leave the text selected instead.
      if (field.current) getSelection()?.selectAllChildren(field.current);
      setStatus("failed");
    }
  }

  return (
    <div className="setup-copy">
      <div className="chips" role="group" aria-label="What to copy">
        {options.map((o) => (
          <button
            key={o.id}
            type="button"
            className="chip"
            aria-pressed={o.id === selected}
            onClick={() => {
              setSelected(o.id);
              setStatus("idle");
            }}
          >
            {o.label}
          </button>
        ))}
      </div>
      <div className={`copy-bar ${status === "copied" ? "is-copied" : ""}`}>
        <code ref={field}>{current.text}</code>
        <button type="button" onClick={copy}>
          <Icon name={status === "copied" ? "check" : "copy"} size={18} />
          <span>{status === "copied" ? "Copied" : "Copy"}</span>
        </button>
      </div>
      <p className="copy-status" role="status">
        {status === "copied"
          ? "Copied. Paste it into your agent."
          : status === "failed"
            ? "Copying is blocked here. The text is selected, so copy it by hand."
            : ""}
      </p>
    </div>
  );
}
