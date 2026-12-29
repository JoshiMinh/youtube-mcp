"use client";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main id="main" className="page message">
      <h1>This page couldn’t load</h1>
      <p className="muted">
        The service may be paused or temporarily unavailable. No private error
        details are displayed.
      </p>
      <button className="button primary" onClick={reset}>
        Try again
      </button>
      <a href="/docs" className="text-link">
        Open documentation
      </a>
    </main>
  );
}
