<p align="center">
  <img src="docs/youtube.svg" width="96" alt="YouTube logo">
</p>

<h1 align="center">YouTube MCP</h1>

<p align="center">
  Let Claude, ChatGPT and other assistants work with your YouTube account over the Model Context Protocol.
</p>

<p align="center">
  <a href="https://youtube-mcp-joshiminh.vercel.app">Live site</a> |
  <a href="docs/self-hosting.md">Self-hosting</a> |
  <a href="docs/architecture.md">Architecture</a> |
  <a href="SECURITY.md">Security</a>
</p>

## Features

- Search videos, channels and playlists, and read their details and statistics.
- Manage playlists, subscriptions, likes and comments.
- Sort, deduplicate and merge playlists, with a preview first.
- Read daily analytics for your own channel.
- Approve public, bulk and destructive changes in the dashboard before they run.

Not supported: scraping, downloads, Watch History, Watch Later and YouTube Music libraries.

## Connect

Add this endpoint to your assistant as a Streamable HTTP server with OAuth:

```text
https://youtube-mcp-joshiminh.vercel.app/mcp
```

For Claude Code:

```sh
claude mcp add --transport http youtube https://youtube-mcp-joshiminh.vercel.app/mcp
```

Sign in with Google when asked, then try "Show me my playlists". The hosted site is a pilot for invited accounts; to use your own, self-host it.

## Self-host

You need Node.js 24, pnpm, a Google Cloud project with the YouTube Data API, and a Cloud Firestore database.

```sh
git clone https://github.com/JoshiMinh/youtube-mcp.git
cd youtube-mcp
pnpm install --frozen-lockfile
cp .env.example .env.local   # fill in, never commit
pnpm build && pnpm start
```

The [self-hosting guide](docs/self-hosting.md) covers the variables, Firestore setup and OAuth callbacks.

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FJoshiMinh%2Fyoutube-mcp&project-name=youtube-mcp&repository-name=youtube-mcp&env=APP_URL,FIREBASE_PROJECT_ID,FIREBASE_SERVICE_ACCOUNT_JSON,BETTER_AUTH_SECRET,GOOGLE_CLIENT_ID,GOOGLE_CLIENT_SECRET,TOKEN_ENCRYPTION_KEY,CRON_SECRET,PILOT_EMAILS,OPERATOR_EMAIL&envDescription=Configure%20your%20Google%20project%20and%20Cloud%20Firestore%20database.%20All%20secrets%20are%20server-only.&envLink=https%3A%2F%2Fgithub.com%2FJoshiMinh%2Fyoutube-mcp%2Fblob%2Fmain%2Fdocs%2Fself-hosting.md)

## Safety and limits

- Every request is checked for consent, invitation, ownership, app permission and Google scope.
- Google tokens are encrypted with AES-256-GCM, and browsers have no direct database access.
- Default daily limits per user: 5 searches and 1,000 other quota units.
- A write whose response is lost is never retried automatically; the job stops for review.
- While the Google app is in testing mode, YouTube access expires after 7 days.

## Develop

```sh
pnpm typecheck
pnpm test       # Firestore emulator, needs Java 25
pnpm build
pnpm test:e2e
```

Interface and routes are in `src/app`; authentication, tools, quotas and jobs are in `src/server`. See [contributing](CONTRIBUTING.md) and [acceptance checks](docs/acceptance.md).

## License

[MIT](LICENSE). Independent project, not affiliated with or endorsed by Google, YouTube, OpenAI or Anthropic.
