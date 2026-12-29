# Contributing

Use Node.js 24 and the committed pnpm lockfile. Run `pnpm install --frozen-lockfile`, `pnpm typecheck`, `pnpm test`, and `pnpm build`. See [self-hosting](docs/SELF-HOSTING.md) for a dedicated local test database and Google project.

Add tools in `src/server/tools/` (`read.ts`, `write.ts`, `workflow.ts`) with constrained schemas, explicit scopes, useful descriptions, and truthful read-only/destructive annotations. Declare mutations with `change()` so they go through approval and idempotency controls. `tests/tools.test.ts` records what every tool does: add a case for a new tool, and review the snapshot diff before accepting it. Never add arbitrary URL fetching, scraping, token passthrough, or embedded LLM dependencies.

Test owner isolation, quota failures, and uncertain writes for stateful changes. Keep docs and generated tool descriptions aligned. Never use a contributor’s real YouTube library for destructive tests. Discuss policy or API compatibility changes before changing capability promises.
