import { redis } from "./redis.client.js";

interface RateLimitConfig {
  maxRequests: number;
  windowSeconds: number;
}

export const rateLimiter = {
  async isRateLimited(
    key: string,
    config: RateLimitConfig,
  ): Promise<{ limited: boolean; remaining: number }> {
    const redisKey = `rate_limit:${key}`;
    const current = await redis.incr(redisKey);

    if (current === 1) {
      await redis.expire(redisKey, config.windowSeconds);
    }

    const remaining = Math.max(0, config.maxRequests - current);

    return {
      limited: current > config.maxRequests,
      remaining,
    };
  },
};
