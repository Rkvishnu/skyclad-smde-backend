import { AppError } from "./errors";

interface RateWindow {
  count: number;
  resetAt: number;
}

export class InMemoryRateLimiter {
  private readonly windows = new Map<string, RateWindow>();

  constructor(private readonly limit: number, private readonly windowMs: number) {}

  check(key: string): void {
    const now = Date.now();
    const current = this.windows.get(key);

    if (!current || current.resetAt <= now) {
      this.windows.set(key, { count: 1, resetAt: now + this.windowMs });
      return;
    }

    if (current.count >= this.limit) {
      throw new AppError(429, "RATE_LIMITED", "Too many requests", {
        retryAfterMs: current.resetAt - now
      });
    }

    current.count += 1;
    this.windows.set(key, current);
  }
}
