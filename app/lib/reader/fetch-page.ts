import { lookup } from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import type { Readable } from "node:stream";
import { createBrotliDecompress, createGunzip, createInflate } from "node:zlib";
import { checkUrl, isPublicAddress } from "./address";
import { ReadError } from "./types";

export const userAgent = "VoidHubReader/1.0 (VOID HUB; reads a few public company pages; follows robots.txt)";
export const robotsName = "VoidHubReader";

export type Network = {
  resolve(host: string): Promise<string[]>;
  // Only tests replace this. It runs after the address check, so it cannot widen what is allowed.
  route(address: string, port: number): { host: string; port: number };
};

export type Limits = { timeoutMs: number; maxBytes: number; maxRedirects: number };

export const realNetwork: Network = {
  async resolve(host) {
    return (await lookup(host, { all: true })).map((entry) => entry.address);
  },
  route: (address, port) => ({ host: address, port }),
};

export type Budget = { msLeft: number; bytesLeft: number };

export type Wanted = "page" | "robots";

export type Answer =
  | { kind: "redirect"; to: string }
  | { kind: "page"; status: number; contentType: string; body: Buffer };

async function publicAddress(host: string, network: Network): Promise<string> {
  let addresses: string[];
  try {
    addresses = await network.resolve(host);
  } catch {
    throw new ReadError("unreachable");
  }
  if (addresses.length === 0) throw new ReadError("unreachable");
  if (!addresses.every(isPublicAddress)) throw new ReadError("blocked_address");
  return addresses.find((address) => !address.includes(":")) ?? addresses[0];
}

function decoder(encoding: string): (Readable & NodeJS.WritableStream) | null {
  switch (encoding.trim().toLowerCase()) {
    case "":
    case "identity":
      return null;
    case "gzip":
    case "x-gzip":
      return createGunzip();
    case "deflate":
      return createInflate();
    case "br":
      return createBrotliDecompress();
    default:
      throw new ReadError("not_text");
  }
}

async function readBody(response: http.IncomingMessage, budget: Budget): Promise<Buffer> {
  if (Number(response.headers["content-length"]) > budget.bytesLeft) throw new ReadError("too_large");
  const unpack = decoder(response.headers["content-encoding"] ?? "");
  const limit = budget.bytesLeft;
  let received = 0;
  const chunks: Buffer[] = [];

  return new Promise((resolve, reject) => {
    const fail = (error: Error) => {
      reject(error);
      response.destroy();
      unpack?.destroy();
    };
    let size = 0;
    const collect = (chunk: Buffer) => {
      size += chunk.length;
      budget.bytesLeft = limit - Math.max(size, received);
      if (size > limit) return fail(new ReadError("too_large"));
      chunks.push(chunk);
    };
    const finish = () => resolve(Buffer.concat(chunks));

    response.on("data", (chunk: Buffer) => {
      received += chunk.length;
      if (received > limit) fail(new ReadError("too_large"));
    });
    response.on("error", fail);
    response.on("aborted", () => fail(new ReadError("unreachable")));
    if (unpack) {
      unpack.on("data", collect);
      unpack.on("error", fail);
      unpack.on("end", finish);
      response.pipe(unpack);
    } else {
      response.on("data", collect);
      response.on("end", finish);
    }
  });
}

function send(
  url: URL,
  address: string,
  wanted: Wanted,
  network: Network,
  budget: Budget,
  signal: AbortSignal,
): Promise<Answer> {
  const secure = url.protocol === "https:";
  const target = network.route(address, Number(url.port) || (secure ? 443 : 80));
  return new Promise((resolve, reject) => {
    // Connecting to the checked number, not the name, means a second DNS answer cannot change the target.
    const request = (secure ? https : http).request({
      host: target.host,
      port: target.port,
      path: url.pathname + url.search,
      method: "GET",
      agent: false,
      signal,
      headers: {
        Host: url.host,
        "User-Agent": userAgent,
        Accept: "text/html,application/xhtml+xml,text/plain;q=0.8",
        "Accept-Encoding": "gzip, deflate, br",
        "Accept-Language": "en",
      },
      ...(secure ? { servername: url.hostname, rejectUnauthorized: true } : {}),
    });
    request.on("error", reject);
    request.on("upgrade", (_response, socket) => {
      socket.destroy();
      reject(new ReadError("not_text"));
    });
    request.on("response", (response) => {
      const status = response.statusCode ?? 0;
      const location = response.headers.location;
      if ([301, 302, 303, 307, 308].includes(status) && location) {
        response.destroy();
        return resolve({ kind: "redirect", to: location });
      }
      const contentType = response.headers["content-type"] ?? "";
      if (status < 200 || status > 299) {
        response.destroy();
        return resolve({ kind: "page", status, contentType, body: Buffer.alloc(0) });
      }
      if (wanted === "page" && !/^\s*(text\/html|application\/xhtml\+xml|text\/plain)\s*(;|$)/i.test(contentType)) {
        response.destroy();
        return reject(new ReadError("not_text"));
      }
      readBody(response, budget)
        .then((body) => resolve({ kind: "page", status, contentType, body }))
        .catch((error) => {
          reject(error);
          response.destroy();
        });
    });
    request.end();
  });
}

export async function requestOnce(
  address: URL,
  wanted: Wanted,
  network: Network,
  budget: Budget,
  stop?: AbortSignal,
): Promise<Answer> {
  const url = checkUrl(address.href);
  const started = performance.now();
  const timer = new AbortController();
  const timeout = setTimeout(() => timer.abort(), Math.max(0, budget.msLeft));
  const signal = stop ? AbortSignal.any([stop, timer.signal]) : timer.signal;
  let onAbort = () => {};
  const aborted = new Promise<never>((_, reject) => {
    onAbort = () => reject(new ReadError(stop?.aborted ? "stopped" : "timeout"));
    if (signal.aborted) onAbort();
    else signal.addEventListener("abort", onAbort, { once: true });
  });
  try {
    const work = publicAddress(url.hostname, network).then((ip) => {
      signal.throwIfAborted();
      return send(url, ip, wanted, network, budget, signal);
    });
    return await Promise.race([aborted, work]);
  } catch (error) {
    if (error instanceof ReadError) throw error;
    if (signal.aborted) throw new ReadError(stop?.aborted ? "stopped" : "timeout");
    throw new ReadError("unreachable");
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener("abort", onAbort);
    budget.msLeft -= performance.now() - started;
  }
}
