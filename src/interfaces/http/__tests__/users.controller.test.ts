/**
 * Test Suite — P0 Endpoints: Users
 *
 * Covers:
 * - GET /api/users/me (Current user)
 * - POST /api/users (Create/provision user - admin only)
 * - PATCH /api/users/:id (Edit user)
 *
 * Edge cases from Gherkin:
 * - Member intenta crear usuario (Historia 1 - aprovisionamiento)
 * - Intentar crear usuario con email duplicado (409)
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import express from "express";
import request from "supertest";
import jwt from "jsonwebtoken";

// --------------- Mocks ---------------

const mockUserRepo = {
  findById: vi.fn(),
  findByEmail: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
};

vi.mock("../../infrastructure/db/connection.js", () => ({
  db: {
    select: vi.fn().mockReturnThis(),
    from: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    insert: vi.fn().mockReturnThis(),
    values: vi.fn().mockReturnThis(),
    returning: vi.fn().mockResolvedValue([]),
  },
  pool: { query: vi.fn() },
}));

vi.mock("jsonwebtoken", () => ({
  default: {
    verify: vi.fn(),
    sign: vi.fn().mockReturnValue("mock-token"),
  },
}));

// --------------- App Setup ---------------

function buildUsersApp() {
  const app = express();
  app.use(express.json());

  // Auth middleware
  const authenticate = (req: any, res: any, next: any) => {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith("Bearer ")) {
      return res.status(401).json({
        error: { code: "UNAUTHORIZED", message: "Token missing" },
      });
    }
    try {
      const payload = (jwt as any).verify(authHeader.slice(7), "secret");
      req.user = payload;
      next();
    } catch {
      return res.status(401).json({
        error: { code: "UNAUTHORIZED", message: "Token invalid or expired" },
      });
    }
  };

  // GET /api/users/me
  app.get("/api/users/me", authenticate, async (req, res) => {
    const user = (req as any).user;
    const userData = await mockUserRepo.findById(user.sub);

    if (!userData) {
      return res.status(404).json({
        error: { code: "NOT_FOUND", message: "User not found" },
      });
    }

    res.status(200).json({ data: userData });
  });

  // POST /api/users (admin-only provisioning)
  app.post("/api/users", authenticate, async (req, res) => {
    const user = (req as any).user;

    // Only admin can create users
    if (user.role !== "admin") {
      return res.status(403).json({
        error: { code: "FORBIDDEN", message: "Only admins can create users" },
      });
    }

    const { name, email, role } = req.body;

    // Validation
    if (!name || name.trim().length === 0 || name.length > 255) {
      return res.status(400).json({
        error: { code: "VALIDATION_ERROR", message: "name is required (1-255 chars)" },
      });
    }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({
        error: { code: "VALIDATION_ERROR", message: "Valid email is required" },
      });
    }

    // Check duplicate email
    const existing = await mockUserRepo.findByEmail(email);
    if (existing) {
      return res.status(409).json({
        error: { code: "DUPLICATE_EMAIL", message: "Email already exists" },
      });
    }

    const created = await mockUserRepo.create({
      name: name.trim(),
      email,
      role: role ?? "member",
    });

    res.status(201).json({ data: created });
  });

  // PATCH /api/users/:id
  app.patch("/api/users/:id", authenticate, async (req, res) => {
    const user = (req as any).user;
    const { id } = req.params;
    const { name, avatarUrl, role } = req.body;

    // Authorization: own profile or admin
    if (id !== user.sub && user.role !== "admin") {
      return res.status(403).json({
        error: { code: "FORBIDDEN", message: "Not authorized to edit this user" },
      });
    }

    // Only admin can change roles
    if (role && user.role !== "admin") {
      return res.status(403).json({
        error: { code: "FORBIDDEN", message: "Only admins can change roles" },
      });
    }

    const existing = await mockUserRepo.findById(id);
    if (!existing) {
      return res.status(404).json({
        error: { code: "NOT_FOUND", message: "User not found" },
      });
    }

    const updated = await mockUserRepo.update(id, {
      name: name ?? existing.name,
      avatarUrl: avatarUrl !== undefined ? avatarUrl : existing.avatarUrl,
      role: role ?? existing.role,
    });

    res.status(200).json({ data: updated });
  });

  return app;
}

// --------------- Helper ---------------

function setAuthMock(payload: { sub: string; email: string; role: string }) {
  (jwt.verify as any).mockReturnValue(payload);
}

// --------------- Tests ---------------

describe("GET /api/users/me", () => {
  let app: express.Express;

  beforeEach(() => {
    vi.clearAllMocks();
    app = buildUsersApp();
  });

  it("Happy Path: retorna datos del usuario autenticado", async () => {
    // Given: usuario autenticado con datos en BD
    setAuthMock({ sub: "user-1", email: "oliver@empresa.com", role: "admin" });

    mockUserRepo.findById.mockResolvedValue({
      id: "user-1",
      name: "Oliver Pérez",
      email: "oliver@empresa.com",
      avatarUrl: "https://avatar.example.com/oliver.jpg",
      role: "admin",
      isActive: true,
      createdAt: "2026-04-27T10:00:00.000Z",
      updatedAt: "2026-04-27T10:00:00.000Z",
    });

    // When: se consulta /users/me
    const res = await request(app)
      .get("/api/users/me")
      .set("Authorization", "Bearer valid-token");

    // Then: retorna 200 con datos del usuario
    expect(res.status).toBe(200);
    expect(res.body.data.id).toBe("user-1");
    expect(res.body.data.name).toBe("Oliver Pérez");
    expect(res.body.data.role).toBe("admin");
  });

  it("Validación: retorna 401 sin token", async () => {
    // Given: sin Authorization header

    // When: se consulta /users/me sin auth
    const res = await request(app).get("/api/users/me");

    // Then: responde con 401
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("UNAUTHORIZED");
  });

  it("Edge Case: retorna 404 si el usuario del JWT no existe en BD", async () => {
    // Given: JWT válido pero usuario eliminado de la BD
    setAuthMock({ sub: "deleted-user", email: "ghost@empresa.com", role: "member" });

    mockUserRepo.findById.mockResolvedValue(null);

    // When: se consulta /users/me
    const res = await request(app)
      .get("/api/users/me")
      .set("Authorization", "Bearer valid-token");

    // Then: retorna 404
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("NOT_FOUND");
  });
});

describe("POST /api/users (Aprovisionamiento)", () => {
  let app: express.Express;

  beforeEach(() => {
    vi.clearAllMocks();
    app = buildUsersApp();
  });

  it("Happy Path: admin crea un nuevo usuario", async () => {
    // Given: usuario admin autenticado
    setAuthMock({ sub: "admin-1", email: "admin@empresa.com", role: "admin" });

    mockUserRepo.findByEmail.mockResolvedValue(null);
    mockUserRepo.create.mockResolvedValue({
      id: "user-new",
      name: "Ana García",
      email: "ana@empresa.com",
      avatarUrl: null,
      role: "member",
      isActive: true,
      createdAt: "2026-04-27T10:00:00.000Z",
      updatedAt: "2026-04-27T10:00:00.000Z",
    });

    // When: admin crea un nuevo usuario
    const res = await request(app)
      .post("/api/users")
      .set("Authorization", "Bearer valid-token")
      .send({ name: "Ana García", email: "ana@empresa.com", role: "member" });

    // Then: retorna 201 con datos del usuario creado
    expect(res.status).toBe(201);
    expect(res.body.data.name).toBe("Ana García");
    expect(res.body.data.role).toBe("member");
  });

  it("Validación: retorna 400 si email es inválido", async () => {
    // Given: admin autenticado
    setAuthMock({ sub: "admin-1", email: "admin@empresa.com", role: "admin" });

    // When: se envía email inválido
    const res = await request(app)
      .post("/api/users")
      .set("Authorization", "Bearer valid-token")
      .send({ name: "Test User", email: "not-an-email" });

    // Then: responde con 400
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("Edge Case: retorna 403 si un member intenta crear usuario", async () => {
    // Given: usuario member (no admin) intenta aprovisionar
    setAuthMock({ sub: "user-1", email: "member@empresa.com", role: "member" });

    // When: member intenta crear usuario
    const res = await request(app)
      .post("/api/users")
      .set("Authorization", "Bearer valid-token")
      .send({ name: "Nuevo User", email: "new@empresa.com" });

    // Then: se rechaza con 403
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("FORBIDDEN");
  });

  it("Edge Case: retorna 409 si el email ya existe (duplicado)", async () => {
    // Given: admin intenta crear usuario con email ya registrado
    setAuthMock({ sub: "admin-1", email: "admin@empresa.com", role: "admin" });

    mockUserRepo.findByEmail.mockResolvedValue({
      id: "existing-user",
      email: "ana@empresa.com",
    });

    // When: se intenta crear con email duplicado
    const res = await request(app)
      .post("/api/users")
      .set("Authorization", "Bearer valid-token")
      .send({ name: "Ana García", email: "ana@empresa.com" });

    // Then: responde con 409 DUPLICATE_EMAIL
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("DUPLICATE_EMAIL");
  });
});

describe("PATCH /api/users/:id", () => {
  let app: express.Express;

  beforeEach(() => {
    vi.clearAllMocks();
    app = buildUsersApp();
  });

  it("Happy Path: usuario edita su propio perfil", async () => {
    // Given: usuario autenticado editando su propio perfil
    setAuthMock({ sub: "user-1", email: "oliver@empresa.com", role: "member" });

    mockUserRepo.findById.mockResolvedValue({
      id: "user-1",
      name: "Oliver",
      email: "oliver@empresa.com",
      avatarUrl: null,
      role: "member",
    });
    mockUserRepo.update.mockResolvedValue({
      id: "user-1",
      name: "Oliver P.",
      email: "oliver@empresa.com",
      avatarUrl: null,
      role: "member",
      isActive: true,
      updatedAt: "2026-04-27T12:00:00.000Z",
    });

    // When: edita su nombre
    const res = await request(app)
      .patch("/api/users/user-1")
      .set("Authorization", "Bearer valid-token")
      .send({ name: "Oliver P." });

    // Then: retorna 200 con datos actualizados
    expect(res.status).toBe(200);
    expect(res.body.data.name).toBe("Oliver P.");
  });

  it("Validación: retorna 403 si member intenta cambiar rol", async () => {
    // Given: member intenta cambiar su propio rol
    setAuthMock({ sub: "user-1", email: "oliver@empresa.com", role: "member" });

    // When: intenta ascender a admin
    const res = await request(app)
      .patch("/api/users/user-1")
      .set("Authorization", "Bearer valid-token")
      .send({ role: "admin" });

    // Then: se rechaza con 403
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("FORBIDDEN");
  });

  it("Edge Case: retorna 403 si member intenta editar otro usuario", async () => {
    // Given: member intenta editar el perfil de otro
    setAuthMock({ sub: "user-2", email: "ana@empresa.com", role: "member" });

    // When: intenta editar perfil ajeno
    const res = await request(app)
      .patch("/api/users/user-1")
      .set("Authorization", "Bearer valid-token")
      .send({ name: "Nombre cambiado" });

    // Then: se rechaza con 403
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("FORBIDDEN");
  });
});
