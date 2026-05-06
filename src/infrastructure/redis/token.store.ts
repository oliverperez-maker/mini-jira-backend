import { redis } from "./redis.client.js";
import bcrypt from "bcryptjs";

const REFRESH_PREFIX = "refresh_token:";
const LOCK_PREFIX = "refresh_lock:";

export const tokenStore = {
  async saveRefreshToken(
    userId: string,
    token: string,
    ttlSeconds: number,
  ): Promise<void> {
    const hash = await bcrypt.hash(token, 10);
    await redis.set(`${REFRESH_PREFIX}${userId}`, hash, "EX", ttlSeconds);
  },

  async verifyRefreshToken(
    userId: string,
    token: string,
  ): Promise<boolean> {
    const stored = await redis.get(`${REFRESH_PREFIX}${userId}`);
    if (!stored) return false;
    return bcrypt.compare(token, stored);
  },

  async deleteRefreshToken(userId: string): Promise<void> {
    await redis.del(`${REFRESH_PREFIX}${userId}`);
  },

  async acquireRefreshLock(userId: string): Promise<boolean> {
    const result = await redis.set(
      `${LOCK_PREFIX}${userId}`,
      "1",
      "EX",
      5,
      "NX",
    );
    return result === "OK";
  },

  async releaseRefreshLock(userId: string): Promise<void> {
    await redis.del(`${LOCK_PREFIX}${userId}`);
  },
};
