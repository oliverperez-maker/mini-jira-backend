import "dotenv/config";
import { app } from "./app.js";
import { pool } from "./infrastructure/db/connection.js";
import { redis } from "./infrastructure/redis/redis.client.js";

const PORT = Number(process.env.PORT) || 3000;

async function bootstrap() {
  // Verificar conexión a PostgreSQL
  await pool.query("SELECT 1");
  console.log("[db] PostgreSQL connected");

  // Verificar conexión a Redis
  await redis.ping();
  console.log("[redis] Redis connected");

  app.listen(PORT, () => {
    console.log(`[server] Running on http://localhost:${PORT}`);
  });
}

bootstrap().catch((err) => {
  console.error("[server] Failed to start:", err);
  process.exit(1);
});
