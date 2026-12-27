import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  createHash,
  timingSafeEqual,
} from "node:crypto";
import { requireEnv, appUrl } from "./config";
import { AppError } from "./errors";
export function seal(value: string) {
  const key = Buffer.from(requireEnv("TOKEN_ENCRYPTION_KEY"), "base64");
  if (key.length !== 32)
    throw new Error("TOKEN_ENCRYPTION_KEY must decode to 32 bytes");
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", key, iv);
  return [
    "v1",
    iv.toString("base64url"),
    Buffer.concat([cipher.update(value, "utf8"), cipher.final()]).toString(
      "base64url",
    ),
    cipher.getAuthTag().toString("base64url"),
  ].join(".");
}
export function unseal(value: string) {
  const [v, iv, data, tag] = value.split(".");
  if (v !== "v1" || !iv || !data || !tag)
    throw new Error("Invalid encrypted token");
  const decipher = createDecipheriv(
    "aes-256-gcm",
    Buffer.from(requireEnv("TOKEN_ENCRYPTION_KEY"), "base64"),
    Buffer.from(iv, "base64url"),
  );
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return (
    decipher.update(Buffer.from(data, "base64url"), undefined, "utf8") +
    decipher.final("utf8")
  );
}
export function digest(value: unknown) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}
export function safeEqual(a: string, b: string) {
  const x = Buffer.from(a),
    y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
export type SearchParams = Record<string, string | string[] | undefined>;
// A page's search params back as a query. Signed OAuth requests repeat some
// names, and dropping a repeat breaks the signature.
export function toQuery(params: SearchParams) {
  return new URLSearchParams(
    Object.entries(params).flatMap(([name, value]) =>
      [value ?? []].flat().map((item) => [name, item]),
    ),
  );
}
export function sameOrigin(request: Request) {
  if (request.headers.get("origin") !== appUrl())
    throw new AppError(
      "invalid_origin",
      "Use the account dashboard to perform this action.",
      403,
    );
}
