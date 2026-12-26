"use client";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main id="main" className="workspace-main">
      <h1>This page couldn’t load.</h1>
      <p className="muted">
        The service may be paused or temporarily unavailable. No private error
        details are displayed.
      </p>
      <button className="button primary" onClick={reset}>
        Try again
      </button>
      <p>
        <a href="/docs">Open documentation</a>
      </p>
    </main>
  );
}
