import "server-only";

import { lookup as dnsLookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";

import { UserError } from "@/server/user-error";

/**
 * Downloads a public http(s) file for "Upload from a URL", with a time limit
 * and a size cap. To keep the server from being pointed at internal
 * services, every host (including each redirect) must resolve only to public
 * addresses.
 */

const blocked = new BlockList();
for (const [network, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
] as const) {
  blocked.addSubnet(network, prefix, "ipv4");
}
for (const [network, prefix] of [
  ["::", 128],
  ["::1", 128],
  ["64:ff9b::", 96],
  ["100::", 64],
  ["2001:db8::", 32],
  ["fc00::", 7],
  ["fe80::", 10],
  ["ff00::", 8],
] as const) {
  blocked.addSubnet(network, prefix, "ipv6");
}

/** True for loopback, private, link-local, reserved and multicast addresses. */
export function isBlockedAddress(address: string): boolean {
  const version = isIP(address);
  if (version === 4) return blocked.check(address, "ipv4");
  if (version === 6) {
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address);
    if (mapped) return blocked.check(mapped[1]!, "ipv4");
    if (/^::ffff:/i.test(address)) return true;
    return blocked.check(address, "ipv6");
  }
  return true;
}

export type Lookup = (host: string) => Promise<string[]>;

const defaultLookup: Lookup = async (host) =>
  (await dnsLookup(host, { all: true, verbatim: true })).map((a) => a.address);

export interface DownloadOptions {
  maxBytes: number;
  timeoutMs: number;
  maxRedirects?: number;
  lookup?: Lookup;
  /** Tests only: allow loopback hosts (a local test server). */
  allowPrivateAddresses?: boolean;
}

export interface DownloadedFile {
  bytes: Uint8Array;
  filename: string;
}

const NOT_REACHABLE =
  "That URL can't be used. Use a public http(s) link to a file.";

async function checkUrl(url: URL, options: DownloadOptions) {
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new UserError("Use an http:// or https:// link.", "url");
  }
  if (url.username || url.password) {
    throw new UserError(
      "Links with a user name or password can't be used.",
      "url",
    );
  }
  if (options.allowPrivateAddresses) return;
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const addresses = isIP(host)
    ? [host]
    : await (options.lookup ?? defaultLookup)(host).catch(() => []);
  if (addresses.length === 0) {
    throw new UserError("That URL's host couldn't be found.", "url");
  }
  if (addresses.some(isBlockedAddress)) {
    throw new UserError(NOT_REACHABLE, "url");
  }
}

function filenameFrom(response: Response, url: URL): string {
  const disposition = response.headers.get("content-disposition") ?? "";
  const star = /filename\*\s*=\s*UTF-8''([^;]+)/i.exec(disposition);
  const plain = /filename\s*=\s*"?([^";]+)"?/i.exec(disposition);
  let name = "";
  try {
    name = star ? decodeURIComponent(star[1]!) : (plain?.[1] ?? "");
  } catch {
    name = plain?.[1] ?? "";
  }
  if (!name) {
    const last = url.pathname.split("/").filter(Boolean).pop() ?? "";
    try {
      name = decodeURIComponent(last);
    } catch {
      name = last;
    }
  }
  name = name.replace(/[\\/]/g, "_").trim();
  return name.slice(0, 255) || url.hostname;
}

export async function downloadPublicFile(
  rawUrl: string,
  options: DownloadOptions,
): Promise<DownloadedFile> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new UserError("Enter a valid URL.", "url");
  }
  const signal = AbortSignal.timeout(options.timeoutMs);
  const maxRedirects = options.maxRedirects ?? 3;
  const seconds = Math.round(options.timeoutMs / 1000);

  try {
    for (let hop = 0; ; hop++) {
      await checkUrl(url, options);
      const response = await fetch(url, { redirect: "manual", signal });
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get("location");
        await response.body?.cancel();
        if (!location || hop >= maxRedirects) {
          throw new UserError("That URL redirects too many times.", "url");
        }
        url = new URL(location, url);
        continue;
      }
      if (!response.ok || !response.body) {
        await response.body?.cancel();
        throw new UserError(
          `The file couldn't be downloaded (HTTP ${response.status}).`,
          "url",
        );
      }
      const declared = Number(response.headers.get("content-length"));
      if (Number.isFinite(declared) && declared > options.maxBytes) {
        await response.body.cancel();
        throw new UserError(tooLarge(options.maxBytes), "url");
      }
      const bytes = await readCapped(response.body, options.maxBytes);
      return { bytes, filename: filenameFrom(response, url) };
    }
  } catch (error) {
    if (error instanceof UserError) throw error;
    if (signal.aborted) {
      throw new UserError(
        `The download took longer than ${seconds} seconds.`,
        "url",
      );
    }
    throw new UserError("The file couldn't be downloaded.", "url");
  }
}

function tooLarge(maxBytes: number) {
  return `The file is larger than ${Math.floor(maxBytes / 1024 / 1024)} MiB.`;
}

async function readCapped(
  body: ReadableStream<Uint8Array>,
  maxBytes: number,
): Promise<Uint8Array> {
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new UserError(tooLarge(maxBytes), "url");
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}
