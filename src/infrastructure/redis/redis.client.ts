import IORedis from "ioredis";

export const redis = new IORedis.default(process.env.REDIS_URL ?? "redis://localhost:6379");

redis.on("error", (err: Error) => {
  console.error("[redis] Connection error:", err.message);
});
