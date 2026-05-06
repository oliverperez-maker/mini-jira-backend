import { Router } from "express";
import { authenticate } from "../middlewares/authenticate.js";
import { db } from "../../../infrastructure/db/connection.js";
import { users } from "../../../infrastructure/db/schema/users.schema.js";
import { eq } from "drizzle-orm";

const router = Router();

// GET /api/users/me — Obtener usuario autenticado
router.get("/me", authenticate, async (req, res) => {
  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.id, req.user!.sub))
    .limit(1);

  if (!user) {
    res.status(404).json({
      error: { code: "NOT_FOUND", message: "User not found" },
    });
    return;
  }

  res.json({
    id: user.id,
    name: user.name,
    email: user.email,
    avatarUrl: user.avatarUrl ?? null,
    role: user.role,
    isActive: user.isActive,
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
  });
});

// GET /api/users — Listar usuarios
router.get("/", authenticate, async (_req, res) => {
  const allUsers = await db.select().from(users);

  res.json(
    allUsers.map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      avatarUrl: u.avatarUrl ?? null,
      role: u.role,
      isActive: u.isActive,
      createdAt: u.createdAt.toISOString(),
      updatedAt: u.updatedAt.toISOString(),
    })),
  );
});

export { router as usersRouter };
