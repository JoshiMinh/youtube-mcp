"use client";
import { useState } from "react";
import { Icon } from "./Icon";
export function CopyButton({ text, label }: { text: string; label?: string }) {
  const [status, setStatus] = useState("Copy");
  return (
    <button
      type="button"
      aria-label={label}
      className="button secondary small"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setStatus("Copied");
        } catch {
          setStatus("Select and copy the URL");
        }
        setTimeout(() => setStatus("Copy"), 2500);
      }}
    >
      <Icon name={status === "Copied" ? "check" : "copy"} size={16} />
      <span aria-live="polite">{status}</span>
    </button>
  );
}
