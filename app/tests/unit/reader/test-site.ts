import http from "node:http";
import type { AddressInfo } from "node:net";
import { createSafeReader } from "@/lib/reader/reader";
import type { Limits, Network } from "@/lib/reader/fetch-page";
import type { Clock } from "@/lib/reader/spacing";

export const publicIp = "93.184.216.34";

export type Page = {
  status?: number;
  type?: string;
  headers?: Record<string, string>;
  body?: string | Buffer;
  handle?: (response: http.ServerResponse) => void;
};

export function fakeClock() {
  let time = 1_000;
  const clock: Clock = {
    now: () => time,
    async sleep(ms) {
      time += ms;
    },
  };
  return clock;
}

export async function startSite(pages: Record<string, Page | string>) {
  const clock = fakeClock();
  const requests: { url: string; at: number; headers: http.IncomingHttpHeaders }[] = [];
  const server = http.createServer((request, response) => {
    const url = `${request.headers.host}${request.url}`;
    requests.push({ url, at: clock.now(), headers: request.headers });
    const found = pages[url] ?? pages[request.url!];
    const page: Page = typeof found === "string" ? { body: found } : (found ?? { status: 404, body: "Not found" });
    if (page.handle) return page.handle(response);
    response.writeHead(page.status ?? 200, { "Content-Type": page.type ?? "text/html; charset=utf-8", ...page.headers });
    response.end(page.body ?? "");
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const { port } = server.address() as AddressInfo;

  const resolved: string[] = [];
  const connected: string[] = [];
  const reader = (answers: Record<string, string[] | (() => string[])> = {}, limits?: Partial<Limits>) => {
    const network: Network = {
      async resolve(host) {
        resolved.push(host);
        const answer = answers[host] ?? [publicIp];
        return typeof answer === "function" ? answer() : answer;
      },
      route(address, wantedPort) {
        connected.push(`${address}:${wantedPort}`);
        return { host: "127.0.0.1", port };
      },
    };
    return createSafeReader({ network, clock, limits });
  };

  return {
    requests,
    resolved,
    connected,
    reader,
    paths: () => requests.map(({ url }) => url),
    stop: () =>
      new Promise<void>((done) => {
        server.close(() => done());
        server.closeAllConnections();
      }),
  };
}

export type Site = Awaited<ReturnType<typeof startSite>>;
