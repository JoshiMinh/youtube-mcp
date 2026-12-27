import https from "node:https";
import { lookup } from "node:dns/promises";
import { isIP, type LookupFunction } from "node:net";
// CIMD only. Resolve once and pin the validated address; never follow redirects.
export function publicAddress(ip: string) {
  if (isIP(ip) !== 4) return false; // Fail closed on IPv6 rather than incompletely classifying special-use ranges.
  const [a, b, c] = ip.split(".").map(Number);
  return !(
    a === 0 ||
    a === 10 ||
    a === 127 ||
    a >= 224 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 &&
      (b === 168 ||
        b === 0 ||
        b === 2 ||
        (b === 88 && c === 99) ||
        (b === 31 && c === 196) ||
        (b === 52 && c === 193) ||
        (b === 175 && c === 48))) ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
    (a === 203 && b === 0 && c === 113)
  );
}
// A `lookup` that always answers with the address already validated. Node asks
// for a list when it races address families, and for one address otherwise.
export function pinnedLookup(address: string): LookupFunction {
  return (_hostname, options, callback) =>
    options.all
      ? callback(null, [{ address, family: 4 }])
      : callback(null, address, 4);
}
export async function safeMetadataFetch(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response> {
  const url = new URL(input instanceof Request ? input.url : String(input));
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    (url.port && url.port !== "443")
  )
    throw new Error("Unsafe metadata URL");
  const addresses = await lookup(url.hostname, { all: true, family: 4 });
  if (!addresses.length || addresses.some((x) => !publicAddress(x.address)))
    throw new Error("Metadata requires a public address");
  return new Promise((resolve, reject) => {
    const req = https.request(
      url,
      {
        method: "GET",
        headers: {
          accept: "application/json",
          ...Object.fromEntries(new Headers(init?.headers).entries()),
        },
        lookup: pinnedLookup(addresses[0].address),
        timeout: 5000,
      },
      (res) => {
        if ((res.statusCode || 500) >= 300 && (res.statusCode || 500) < 400) {
          res.resume();
          reject(new Error("Metadata redirects are not allowed"));
          return;
        }
        let size = 0;
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > 128 * 1024) {
            req.destroy(new Error("Metadata too large"));
            return;
          }
          chunks.push(chunk);
        });
        res.on("end", () =>
          resolve(
            new Response(Buffer.concat(chunks), {
              status: res.statusCode,
              headers: {
                "content-type": String(
                  res.headers["content-type"] || "application/json",
                ),
                "cache-control": String(
                  res.headers["cache-control"] || "max-age=60",
                ),
              },
            }),
          ),
        );
        res.on("error", reject);
      },
    );
    req.on("timeout", () => req.destroy(new Error("Metadata timeout")));
    req.on("error", reject);
    req.end();
  });
}
