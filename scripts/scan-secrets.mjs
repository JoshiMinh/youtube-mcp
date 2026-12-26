import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
const files = execFileSync("git", ["ls-files", "--cached"], {
  encoding: "utf8",
})
  .trim()
  .split(/\r?\n/);
const patterns = [
  /AIza[0-9A-Za-z_-]{30,}/,
  /gh[pousr]_[A-Za-z0-9]{30,}/,
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,
  /postgres(?:ql)?:\/\/[^\s:@]+:[^\s@]+@(?!(?:localhost|127\.0\.0\.1))/,
];
for (const file of files) {
  if (/(^|\/)\.env(?!\.example$)/.test(file))
    throw new Error(`Environment file staged: ${file}`);
  const text = readFileSync(file, "utf8");
  if (patterns.some((p) => p.test(text)))
    throw new Error(
      `Potential credential in ${file}; inspect before publishing.`,
    );
}
console.log(
  `Scanned ${files.length} staged files; no matching credential patterns or private environment files.`,
);
