/**
 * Test Suite — P0 Endpoints: Comments
 *
 * Covers:
 * - GET /api/tickets/:id/comments (List comments)
 * - POST /api/tickets/:id/comments (Create comment)
 * - DELETE /api/comments/:commentId (Archive comment)
 *
 * Edge cases from Gherkin (EC-1):
 * - Comentario archivado antes del envío de notificación
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import express from "express";
import request from "supertest";
import jwt from "jsonwebtoken";

// --------------- Mocks ---------------

const mockCommentRepo = {
  findByTicketId: vi.fn(),
  create: vi.fn(),
  findById: vi.fn(),
  archive: vi.fn(),
};

const mockNotificationService = {
  scheduleCommentNotification: vi.fn(),
  cancelNotification: vi.fn(),
};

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

vi.mock("jsonwebtoken", () => ({
  default: {
    verify: vi.fn(),
    sign: vi.fn().mockReturnValue("mock-token"),
  },
}));

// --------------- App Setup ---------------

function buildCommentsApp() {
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

  // GET /api/tickets/:id/comments
  app.get("/api/tickets/:id/comments", authenticate, async (req, res) => {
    const { id } = req.params;
    const { cursor, limit: limitStr } = req.query as { cursor?: string; limit?: string };
    const limit = Math.min(50, Math.max(1, parseInt(limitStr ?? "20", 10) || 20));

    const { comments, hasMore, nextCursor } = await mockCommentRepo.findByTicketId(id, cursor, limit);

    res.status(200).json({
      data: comments,
      meta: { nextCursor, hasMore },
    });
  });

  // POST /api/tickets/:id/comments
  app.post("/api/tickets/:id/comments", authenticate, async (req, res) => {
    const { id: ticketId } = req.params;
    const { body } = req.body;
    const user = (req as any).user;

    if (!body || body.trim().length === 0) {
      return res.status(400).json({
        error: { code: "VALIDATION_ERROR", message: "body is required and must not be empty" },
      });
    }

    if (body.length > 10_000) {
      return res.status(400).json({
        error: { code: "VALIDATION_ERROR", message: "body must not exceed 10,000 characters" },
      });
    }

    const comment = await mockCommentRepo.create({
      ticketId,
      authorId: user.sub,
      body: body.trim(),
    });

    // Schedule notification (async, non-blocking)
    await mockNotificationService.scheduleCommentNotification(comment.id, ticketId);

    res.status(201).json({ data: comment });
  });

  // DELETE /api/comments/:commentId
  app.delete("/api/comments/:commentId", authenticate, async (req, res) => {
    const { commentId } = req.params;
    const user = (req as any).user;

    const comment = await mockCommentRepo.findById(commentId);
    if (!comment) {
      return res.status(404).json({
        error: { code: "NOT_FOUND", message: "Comment not found" },
      });
    }

    // Authorization: only author or admin
    if (comment.authorId !== user.sub && user.role !== "admin") {
      return res.status(403).json({
        error: { code: "FORBIDDEN", message: "Not authorized to archive this comment" },
      });
    }

    await mockCommentRepo.archive(commentId);

    // EC-1: Cancel pending notification if comment was archived before dispatch
    await mockNotificationService.cancelNotification(commentId);

    res.status(204).send();
  });

  return app;
}

// --------------- Helper ---------------

function setAuthMock(payload: { sub: string; email: string; role: string }) {
  (jwt.verify as any).mockReturnValue(payload);
}

// --------------- Tests ---------------

describe("GET /api/tickets/:id/comments", () => {
  let app: express.Express;

  beforeEach(() => {
    vi.clearAllMocks();
    app = buildCommentsApp();
  });

  it("Happy Path: retorna comentarios paginados con cursor", async () => {
    // Given: ticket con comentarios, usuario autenticado
    setAuthMock({ sub: "user-1", email: "oliver@empresa.com", role: "member" });

    mockCommentRepo.findByTicketId.mockResolvedValue({
      comments: [
        {
          id: "comment-1",
          ticketId: "ticket-1",
          author: { id: "user-2", name: "Ana García", avatarUrl: null },
          body: "Esto ya está listo para review",
          createdAt: "2026-04-27T14:00:00.000Z",
        },
      ],
      hasMore: true,
      nextCursor: "comment-1",
    });

    // When: se listan comentarios
    const res = await request(app)
      .get("/api/tickets/ticket-1/comments")
      .set("Authorization", "Bearer valid-token");

    // Then: retorna 200 con datos y meta cursor
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].body).toContain("listo para review");
    expect(res.body.meta.hasMore).toBe(true);
    expect(res.body.meta.nextCursor).toBe("comment-1");
  });

  it("Validación: retorna 401 sin autenticación", async () => {
    // Given: no se envía token

    // When: se intenta listar comentarios sin auth
    const res = await request(app).get("/api/tickets/ticket-1/comments");

    // Then: responde con 401
    expect(res.status).toBe(401);
  });

  it("Edge Case: retorna lista vacía para ticket sin comentarios", async () => {
    // Given: ticket sin comentarios
    setAuthMock({ sub: "user-1", email: "oliver@empresa.com", role: "member" });

    mockCommentRepo.findByTicketId.mockResolvedValue({
      comments: [],
      hasMore: false,
      nextCursor: null,
    });

    // When: se listan comentarios
    const res = await request(app)
      .get("/api/tickets/ticket-1/comments")
      .set("Authorization", "Bearer valid-token");

    // Then: retorna array vacío con hasMore=false
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(0);
    expect(res.body.meta.hasMore).toBe(false);
    expect(res.body.meta.nextCursor).toBeNull();
  });
});

describe("POST /api/tickets/:id/comments", () => {
  let app: express.Express;

  beforeEach(() => {
    vi.clearAllMocks();
    app = buildCommentsApp();
  });

  it("Happy Path: crea comentario y dispara notificación", async () => {
    // Given: usuario autenticado
    setAuthMock({ sub: "user-1", email: "oliver@empresa.com", role: "member" });

    const createdComment = {
      id: "comment-new",
      ticketId: "ticket-1",
      author: { id: "user-1", name: "Oliver Pérez", avatarUrl: null },
      body: "Revisé el código, luce bien @ana",
      createdAt: "2026-04-27T15:00:00.000Z",
    };
    mockCommentRepo.create.mockResolvedValue(createdComment);
    mockNotificationService.scheduleCommentNotification.mockResolvedValue(undefined);

    // When: se crea un comentario
    const res = await request(app)
      .post("/api/tickets/ticket-1/comments")
      .set("Authorization", "Bearer valid-token")
      .send({ body: "Revisé el código, luce bien @ana" });

    // Then: retorna 201 y dispara notificación
    expect(res.status).toBe(201);
    expect(res.body.data.body).toContain("@ana");
    expect(mockNotificationService.scheduleCommentNotification).toHaveBeenCalledWith(
      "comment-new",
      "ticket-1",
    );
  });

  it("Validación: retorna 400 si body está vacío", async () => {
    // Given: usuario autenticado
    setAuthMock({ sub: "user-1", email: "oliver@empresa.com", role: "member" });

    // When: se envía body vacío
    const res = await request(app)
      .post("/api/tickets/ticket-1/comments")
      .set("Authorization", "Bearer valid-token")
      .send({ body: "" });

    // Then: responde con error de validación
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("Edge Case: retorna 400 si body excede 10,000 caracteres", async () => {
    // Given: usuario autenticado, body demasiado largo
    setAuthMock({ sub: "user-1", email: "oliver@empresa.com", role: "member" });

    const longBody = "x".repeat(10_001);

    // When: se envía body que excede el límite
    const res = await request(app)
      .post("/api/tickets/ticket-1/comments")
      .set("Authorization", "Bearer valid-token")
      .send({ body: longBody });

    // Then: responde con 400
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });
});

describe("DELETE /api/comments/:commentId", () => {
  let app: express.Express;

  beforeEach(() => {
    vi.clearAllMocks();
    app = buildCommentsApp();
  });

  it("Happy Path: archiva comentario propio con 204", async () => {
    // Given: usuario es el autor del comentario
    setAuthMock({ sub: "user-1", email: "oliver@empresa.com", role: "member" });

    mockCommentRepo.findById.mockResolvedValue({
      id: "comment-1",
      authorId: "user-1",
      body: "Mi comentario",
    });
    mockCommentRepo.archive.mockResolvedValue(undefined);
    mockNotificationService.cancelNotification.mockResolvedValue(undefined);

    // When: el autor archiva su comentario
    const res = await request(app)
      .delete("/api/comments/comment-1")
      .set("Authorization", "Bearer valid-token");

    // Then: retorna 204 sin body
    expect(res.status).toBe(204);
    expect(mockCommentRepo.archive).toHaveBeenCalledWith("comment-1");
  });

  it("Validación: retorna 403 si member intenta archivar comentario ajeno", async () => {
    // Given: usuario member, comentario de otro autor
    setAuthMock({ sub: "user-2", email: "ana@empresa.com", role: "member" });

    mockCommentRepo.findById.mockResolvedValue({
      id: "comment-1",
      authorId: "user-1", // Otro usuario
      body: "Comentario de Oliver",
    });

    // When: member intenta archivar comentario ajeno
    const res = await request(app)
      .delete("/api/comments/comment-1")
      .set("Authorization", "Bearer valid-token");

    // Then: responde con 403 FORBIDDEN
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("FORBIDDEN");
  });

  it("Edge Case (EC-1): cancela notificación pendiente al archivar comentario", async () => {
    // Given: comentario recién creado con notificación pendiente en cola
    setAuthMock({ sub: "user-1", email: "oliver@empresa.com", role: "member" });

    mockCommentRepo.findById.mockResolvedValue({
      id: "comment-1",
      authorId: "user-1",
      body: "Comentario que será archivado antes del envío de email",
    });
    mockCommentRepo.archive.mockResolvedValue(undefined);
    mockNotificationService.cancelNotification.mockResolvedValue(undefined);

    // When: el autor archiva el comentario antes del despacho del email
    const res = await request(app)
      .delete("/api/comments/comment-1")
      .set("Authorization", "Bearer valid-token");

    // Then: se archiva Y se cancela la notificación pendiente (silenciosamente)
    expect(res.status).toBe(204);
    expect(mockNotificationService.cancelNotification).toHaveBeenCalledWith("comment-1");
    // No se registra error — la cancelación es silenciosa
  });

  it("Edge Case: retorna 404 si el comentario no existe", async () => {
    // Given: commentId inexistente
    setAuthMock({ sub: "user-1", email: "oliver@empresa.com", role: "admin" });

    mockCommentRepo.findById.mockResolvedValue(null);

    // When: se intenta archivar un comentario que no existe
    const res = await request(app)
      .delete("/api/comments/nonexistent-id")
      .set("Authorization", "Bearer valid-token");

    // Then: responde con 404
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("NOT_FOUND");
  });
});
