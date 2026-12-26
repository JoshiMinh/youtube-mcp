// Run only from a linked, authorized Vercel project. Values never reach stdout.
import { randomBytes } from "node:crypto";
import { spawnSync } from "node:child_process";
import { readFileSync, appendFileSync } from "node:fs";
const local = readFileSync(".env.local", "utf8");
for (const [name, encoding] of [
  ["BETTER_AUTH_SECRET", "base64url"],
  ["TOKEN_ENCRYPTION_KEY", "base64"],
  ["CRON_SECRET", "base64url"],
]) {
  if (new RegExp(`^${name}=`, "m").test(local)) continue;
  const value = randomBytes(32).toString(encoding);
  const result = spawnSync(
    process.platform === "win32" ? "vercel.cmd" : "vercel",
    ["env", "add", name, "production"],
    {
      input: value,
      encoding: "utf8",
      shell: process.platform === "win32",
      windowsHide: true,
    },
  );
  if (result.status !== 0)
    throw new Error(
      `Unable to store ${name}. Inspect Vercel environment configuration.`,
    );
  appendFileSync(".env.local", `\n${name}=${value}\n`);
  console.log(
    `${name}: stored in Vercel production and ignored local environment.`,
  );
}
