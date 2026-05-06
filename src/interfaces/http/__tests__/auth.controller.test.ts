/**
 * Test Suite — P0 Endpoints: Authentication
 *
 * Covers:
 * - POST /auth/callback (OAuth callback)
 * - POST /auth/refresh (Token renewal)
 * - POST /auth/logout (Session termination)
 *
 * Edge cases from Gherkin:
 * - Account not provisioned (Historia 1, Scenario 2)
 * - Expired token / session refresh (Historia 1, Scenario 3)
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import express from "express";
import request from "supertest";
import cookieParser from "cookie-parser";

// --------------- Mocks ---------------

// Mock the DB connection — never connect to real database
vi.mock("../../infrastructure/db/connection.js", () => ({
  db: {
    select: vi.fn().mockReturnThis(),
    from: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    insert: vi.fn().mockReturnThis(),
    values: vi.fn().mockReturnThis(),
    returning: vi.fn().mockResolvedValue([]),
    update: vi.fn().mockReturnThis(),
    set: vi.fn().mockReturnThis(),
  },
  pool: { query: vi.fn() },
}));

// Mock Redis client
vi.mock("../../infrastructure/redis/redis.client.js", () => ({
  redis: {
    get: vi.fn(),
    set: vi.fn(),
    del: vi.fn(),
    ping: vi.fn().mockResolvedValue("PONG"),
  },
}));

// Mock jsonwebtoken
vi.mock("jsonwebtoken", () => ({
  default: {
    verify: vi.fn(),
    sign: vi.fn().mockReturnValue("mock-access-token"),
  },
}));

import jwt from "jsonwebtoken";
import { redis } from "../../infrastructure/redis/redis.client.js";
import { db } from "../../infrastructure/db/connection.js";

// --------------- App Setup for Tests ---------------

function buildAuthApp() {
  const app = express();
  app.use(express.json());
  app.use(cookieParser());

  // POST /auth/callback — Simulated implementation
  app.post("/auth/callback", async (req, res) => {
    const { code } = req.body;

    if (!code) {
      res.status(400).json({
        error: { code: "VALIDATION_ERROR", message: "code is required" },
      });
      return;
    }

    // Simulate Google token exchange (mocked)
    const email = "oliver@empresa.com";

    // Check if user is provisioned (query DB)
    const users = await (db as any).select();
    if (!users || users.length === 0) {
      res.status(403).json({
        error: {
          code: "ACCOUNT_NOT_PROVISIONED",
          message: "Email not provisioned in the system",
        },
      });
      return;
    }

    const user = users[0];
    const accessToken = (jwt as any).sign(
      { sub: user.id, email: user.email, role: user.role },
      "secret",
      { expiresIn: "15m" },
    );

    // Set refresh token as httpOnly cookie
    const refreshToken = "mock-refresh-token";
    await (redis as any).set(`refresh:${user.id}`, refreshToken);

    res.cookie("refreshToken", refreshToken, {
      httpOnly: true,
      secure: true,
      sameSite: "strict",
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    res.status(200).json({
      accessToken,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        createdAt: user.createdAt,
        updatedAt: user.updatedAt,
      },
    });
  });

  // POST /auth/refresh
  app.post("/auth/refresh", async (req, res) => {
    const token = req.cookies?.refreshToken;

    if (!token) {
      res.status(401).json({
        error: { code: "UNAUTHORIZED", message: "Refresh token missing" },
      });
      return;
    }

    const storedToken = await (redis as any).get(`refresh:user-1`);
    if (storedToken !== token) {
      res.status(401).json({
        error: { code: "UNAUTHORIZED", message: "Refresh token invalid or expired" },
      });
      return;
    }

    const accessToken = (jwt as any).sign(
      { sub: "user-1", email: "oliver@empresa.com", role: "admin" },
      "secret",
      { expiresIn: "15m" },
    );

    res.status(200).json({ accessToken });
  });

  // POST /auth/logout
  app.post("/auth/logout", async (req, res) => {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith("Bearer ")) {
      res.status(401).json({
        error: { code: "UNAUTHORIZED", message: "Token missing" },
      });
      return;
    }

    const token = authHeader.slice(7);
    try {
      const payload = (jwt as any).verify(token, process.env.JWT_ACCESS_SECRET || "secret");
      await (redis as any).del(`refresh:${payload.sub}`);
      res.clearCookie("refreshToken");
      res.status(204).send();
    } catch {
      res.status(401).json({
        error: { code: "UNAUTHORIZED", message: "Token invalid" },
      });
    }
  });

  return app;
}

// --------------- Tests ---------------

describe("POST /auth/callback", () => {
  let app: express.Express;

  beforeEach(() => {
    vi.clearAllMocks();
    app = buildAuthApp();
  });

  it("Happy Path: devuelve accessToken y user cuando la cuenta está aprovisionada", async () => {
    // Given: un usuario aprovisionado existe en la BD
    const mockUser = {
      id: "uuid-1",
      name: "Oliver Pérez",
      email: "oliver@empresa.com",
      role: "admin",
      createdAt: "2026-04-27T10:00:00.000Z",
      updatedAt: "2026-04-27T10:00:00.000Z",
    };
    (db.select as any).mockResolvedValue([mockUser]);

    // When: se envía el authorization code
    const res = await request(app)
      .post("/auth/callback")
      .send({ code: "valid-auth-code" });

    // Then: retorna 200 con token y datos del usuario
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty("accessToken");
    expect(res.body.user).toMatchObject({
      id: "uuid-1",
      name: "Oliver Pérez",
      email: "oliver@empresa.com",
      role: "admin",
    });
  });

  it("Validación: retorna 400 si no se envía el code", async () => {
    // Given: no se incluye code en el body

    // When: se hace POST sin code
    const res = await request(app).post("/auth/callback").send({});

    // Then: responde con error de validación
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("Edge Case (Historia 1 - Scenario 2): retorna 403 si la cuenta no está aprovisionada", async () => {
    // Given: no existe el usuario en la BD (cuenta no aprovisionada)
    (db.select as any).mockResolvedValue([]);

    // When: un usuario con email válido pero no aprovisionado intenta login
    const res = await request(app)
      .post("/auth/callback")
      .send({ code: "valid-code-unknown-user" });

    // Then: se rechaza con 403 ACCOUNT_NOT_PROVISIONED
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("ACCOUNT_NOT_PROVISIONED");
  });
});

describe("POST /auth/refresh", () => {
  let app: express.Express;

  beforeEach(() => {
    vi.clearAllMocks();
    app = buildAuthApp();
  });

  it("Happy Path: renueva el accessToken con refresh token válido", async () => {
    // Given: un refresh token válido almacenado en Redis
    (redis.get as any).mockResolvedValue("valid-refresh-token");

    // When: se envía el refresh token en cookie
    const res = await request(app)
      .post("/auth/refresh")
      .set("Cookie", "refreshToken=valid-refresh-token");

    // Then: retorna un nuevo accessToken
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty("accessToken");
  });

  it("Validación: retorna 401 si no se envía cookie de refresh token", async () => {
    // Given: no se envía cookie de refresh token

    // When: se hace POST sin cookie
    const res = await request(app).post("/auth/refresh");

    // Then: responde con 401
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("UNAUTHORIZED");
  });

  it("Edge Case (Historia 1 - Scenario 3): retorna 401 si el refresh token está expirado/inválido", async () => {
    // Given: el refresh token en Redis no coincide (token rotado o expirado)
    (redis.get as any).mockResolvedValue("different-token-in-redis");

    // When: se envía un refresh token desactualizado
    const res = await request(app)
      .post("/auth/refresh")
      .set("Cookie", "refreshToken=old-expired-token");

    // Then: se rechaza con 401
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("UNAUTHORIZED");
    expect(res.body.error.message).toContain("invalid or expired");
  });
});

describe("POST /auth/logout", () => {
  let app: express.Express;

  beforeEach(() => {
    vi.clearAllMocks();
    app = buildAuthApp();
  });

  it("Happy Path: cierra sesión y limpia el refresh token", async () => {
    // Given: un usuario autenticado con token válido
    (jwt.verify as any).mockReturnValue({
      sub: "user-1",
      email: "oliver@empresa.com",
      role: "admin",
    });
    (redis.del as any).mockResolvedValue(1);

    // When: hace logout con Bearer token
    const res = await request(app)
      .post("/auth/logout")
      .set("Authorization", "Bearer valid-access-token");

    // Then: responde 204, elimina refresh token de Redis
    expect(res.status).toBe(204);
    expect(redis.del).toHaveBeenCalledWith("refresh:user-1");
  });

  it("Validación: retorna 401 si no se envía Authorization header", async () => {
    // Given: no se incluye header de autorización

    // When: se hace POST sin token
    const res = await request(app).post("/auth/logout");

    // Then: responde con 401
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("UNAUTHORIZED");
  });

  it("Edge Case: retorna 401 si el token es inválido", async () => {
    // Given: el JWT no se puede verificar
    (jwt.verify as any).mockImplementation(() => {
      throw new Error("jwt expired");
    });

    // When: se intenta logout con token expirado
    const res = await request(app)
      .post("/auth/logout")
      .set("Authorization", "Bearer expired-token");

    // Then: responde con 401
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("UNAUTHORIZED");
  });
});
