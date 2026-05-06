import type { Request, Response, NextFunction } from "express";
import { rateLimiter } from "../../../infrastructure/redis/rate-limiter.js";

interface RateLimitOptions {
  maxRequests: number;
  windowSeconds: number;
  keyFn: (req: Request) => string;
}

export function rateLimit(options: RateLimitOptions) {
  return async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    const key = options.keyFn(req);
    const result = await rateLimiter.isRateLimited(key, {
      maxRequests: options.maxRequests,
      windowSeconds: options.windowSeconds,
    });

    res.setHeader("X-RateLimit-Remaining", result.remaining);

    if (result.limited) {
      res.status(429).json({
        error: { code: "TOO_MANY_REQUESTS", message: "Rate limit exceeded" },
      });
      return;
    }

    next();
  };
}
