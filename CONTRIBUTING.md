# Contributing

Use Node.js 24 and the committed pnpm lockfile. Run `pnpm install --frozen-lockfile`, `pnpm typecheck`, `pnpm test`, and `pnpm build`. See the README for a dedicated local test database and Google project.

Add tools in `src/server/tools.ts` with constrained schemas, explicit scopes, useful descriptions, and truthful read-only/destructive annotations. Route mutations through approval and idempotency controls. Never add arbitrary URL fetching, scraping, token passthrough, or embedded LLM dependencies.

Test owner isolation, quota failures, and uncertain writes for stateful changes. Keep docs and generated tool descriptions aligned. Never use a contributor’s real YouTube library for destructive tests. Discuss policy or API compatibility changes before changing capability promises.
