export type Clock = {
  now(): number;
  sleep(ms: number, signal?: AbortSignal): Promise<void>;
};

export const realClock: Clock = {
  now: () => performance.now(),
  sleep: (ms, signal) =>
    new Promise((resolve, reject) => {
      if (signal?.aborted) return reject(signal.reason);
      const stop = () => {
        clearTimeout(timer);
        reject(signal!.reason);
      };
      const timer = setTimeout(() => {
        signal?.removeEventListener("abort", stop);
        resolve();
      }, ms);
      signal?.addEventListener("abort", stop, { once: true });
    }),
};

const forgetAfterMs = 60_000;

export class SiteSpacing {
  private readonly lastTurn = new Map<string, number>();

  constructor(private readonly clock: Clock) {}

  async wait(site: string, gapMs: number, signal?: AbortSignal): Promise<void> {
    const now = this.clock.now();
    for (const [name, last] of this.lastTurn) if (last + forgetAfterMs <= now) this.lastTurn.delete(name);
    const turn = Math.max(now, (this.lastTurn.get(site) ?? -Infinity) + gapMs);
    this.lastTurn.set(site, turn);
    for (let left = turn - now; left > 0; left = turn - this.clock.now()) {
      await this.clock.sleep(Math.ceil(left), signal);
    }
  }
}
