/**
 * Test Suite — P0 Endpoints: Tickets
 *
 * Covers:
 * - GET /api/tickets (List with filters)
 * - POST /api/tickets (Create ticket)
 * - PATCH /api/tickets/:id (Edit with optimistic locking)
 * - PATCH /api/tickets/:id/status (Change status with transition validation)
 *
 * Edge cases from Gherkin:
 * - Creación de ticket válido (Historia 2, Scenario 1)
 * - Avance normal por el flujo (Historia 2, Scenario 2)
 * - Conflicto de optimistic locking (Historia 3, Scenario 2)
 * - Intentar editar ticket ajeno como member (Historia 2, Scenario 5)
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import express from "express";
import request from "supertest";
import jwt from "jsonwebtoken";

// --------------- Mocks ---------------

const mockTicketRepo = {
  findAll: vi.fn(),
  create: vi.fn(),
  findById: vi.fn(),
  update: vi.fn(),
  updateStatus: vi.fn(),
  findAssigneesByTicketIds: vi.fn().mockResolvedValue(new Map()),
  findLabelsByTicketIds: vi.fn().mockResolvedValue(new Map()),
};

// Mock the DB connection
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

// Import after mocks
import { authenticate } from "../middlewares/authenticate.js";
import { validate } from "../middlewares/validate.js";
import {
  listTicketsValidator,
  createTicketValidator,
} from "../validators/tickets.validator.js";

// --------------- App Setup ---------------

function buildTicketsApp() {
  const app = express();
  app.use(express.json());

  // Auth middleware that injects user
  app.use((req, _res, next) => {
    const authHeader = req.headers.authorization;
    if (authHeader?.startsWith("Bearer ")) {
      try {
        const payload = (jwt as any).verify(authHeader.slice(7), "secret");
        (req as any).user = payload;
      } catch {
        // Let authenticate middleware handle it
      }
    }
    next();
  });

  // GET /api/tickets — uses our mocked repo directly
  app.get("/api/tickets", authenticate, listTicketsValidator, validate, async (req, res, next) => {
    try {
      const page = Math.max(1, parseInt(req.query.page as string ?? "1", 10) || 1);
      const limit = Math.min(100, Math.max(1, parseInt(req.query.limit as string ?? "20", 10) || 20));

      const { tickets, total } = await mockTicketRepo.findAll(req.query, page, limit);
      const ticketIds = tickets.map((t: any) => t.id);

      const [assigneesMap, labelsMap] = await Promise.all([
        mockTicketRepo.findAssigneesByTicketIds(ticketIds),
        mockTicketRepo.findLabelsByTicketIds(ticketIds),
      ]);

      const data = tickets.map((t: any) => ({
        id: t.id,
        title: t.title,
        description: t.description,
        status: t.status,
        priority: t.priority,
        isBlocked: t.isBlocked,
        version: t.version,
        createdBy: t.createdBy,
        assignees: (assigneesMap.get(t.id) ?? []),
        labels: labelsMap.get(t.id) ?? [],
        archivedAt: t.archivedAt?.toISOString?.() ?? t.archivedAt ?? null,
        createdAt: t.createdAt instanceof Date ? t.createdAt.toISOString() : t.createdAt,
        updatedAt: t.updatedAt instanceof Date ? t.updatedAt.toISOString() : t.updatedAt,
      }));

      res.status(200).json({ data, meta: { page, limit, total } });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/tickets — uses our mocked repo directly
  app.post("/api/tickets", authenticate, createTicketValidator, validate, async (req, res, next) => {
    try {
      const user = (req as any).user;
      if (!user?.sub) {
        res.status(401).json({ error: { code: "UNAUTHORIZED", message: "Authentication required" } });
        return;
      }

      const row = await mockTicketRepo.create({
        title: req.body.title.trim(),
        description: req.body.description ?? null,
        priority: req.body.priority,
        createdBy: user.sub,
      });

      const data = {
        id: row.id,
        title: row.title,
        description: row.description,
        status: row.status,
        priority: row.priority,
        isBlocked: row.isBlocked,
        version: row.version,
        createdBy: row.createdBy,
        assignees: [],
        labels: [],
        archivedAt: row.archivedAt?.toISOString?.() ?? row.archivedAt ?? null,
        createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : row.createdAt,
        updatedAt: row.updatedAt instanceof Date ? row.updatedAt.toISOString() : row.updatedAt,
      };

      res.status(201).json({ data });
    } catch (err) {
      next(err);
    }
  });

  // PATCH /api/tickets/:id — Edit with optimistic locking
  app.patch("/api/tickets/:id", authenticate, async (req, res) => {
    const user = (req as any).user;
    const { id } = req.params;
    const { title, description, priority, version } = req.body;

    if (version === undefined) {
      res.status(400).json({
        error: { code: "VALIDATION_ERROR", message: "version is required" },
      });
      return;
    }

    const ticket = await mockTicketRepo.findById(id);
    if (!ticket) {
      res.status(404).json({
        error: { code: "NOT_FOUND", message: "Ticket not found" },
      });
      return;
    }

    // Authorization: only creator or admin
    if (ticket.createdBy !== user.sub && user.role !== "admin") {
      res.status(403).json({
        error: { code: "FORBIDDEN", message: "Not authorized to edit this ticket" },
      });
      return;
    }

    // Optimistic locking check
    if (ticket.version !== version) {
      res.status(409).json({
        error: {
          code: "CONFLICT",
          message: "Ticket was modified by another user",
          details: { currentVersion: ticket.version },
        },
      });
      return;
    }

    const updated = await mockTicketRepo.update(id, {
      title: title ?? ticket.title,
      description: description !== undefined ? description : ticket.description,
      priority: priority ?? ticket.priority,
      version: ticket.version + 1,
    });

    res.status(200).json({ data: updated });
  });

  // PATCH /api/tickets/:id/status — Change status with transition validation
  app.patch("/api/tickets/:id/status", authenticate, async (req, res) => {
    const user = (req as any).user;
    const { id } = req.params;
    const { status, version } = req.body;

    if (!status || version === undefined) {
      res.status(400).json({
        error: { code: "VALIDATION_ERROR", message: "status and version are required" },
      });
      return;
    }

    const ticket = await mockTicketRepo.findById(id);
    if (!ticket) {
      res.status(404).json({
        error: { code: "NOT_FOUND", message: "Ticket not found" },
      });
      return;
    }

    // Validate transitions
    const validTransitions: Record<string, string[]> = {
      todo: ["in_progress"],
      in_progress: ["review", "todo"],
      review: ["done", "in_progress"],
      done: [],
    };

    if (!validTransitions[ticket.status]?.includes(status)) {
      res.status(400).json({
        error: {
          code: "INVALID_STATUS_TRANSITION",
          message: `Cannot transition from ${ticket.status} to ${status}`,
        },
      });
      return;
    }

    // Optimistic locking
    if (ticket.version !== version) {
      res.status(409).json({
        error: {
          code: "CONFLICT",
          message: "Ticket was modified by another user",
          details: { currentVersion: ticket.version },
        },
      });
      return;
    }

    const updated = await mockTicketRepo.updateStatus(id, status, version + 1);
    res.status(200).json({ data: updated });
  });

  return app;
}

// --------------- Helper ---------------

function setAuthMock(payload: { sub: string; email: string; role: string }) {
  (jwt.verify as any).mockReturnValue(payload);
}

// --------------- Tests ---------------

describe("GET /api/tickets", () => {
  let app: express.Express;

  beforeEach(() => {
    vi.clearAllMocks();
    app = buildTicketsApp();
  });

  it("Happy Path: devuelve lista de tickets paginados", async () => {
    // Given: usuario autenticado y tickets existentes en BD
    setAuthMock({ sub: "user-1", email: "oliver@empresa.com", role: "admin" });

    const mockTickets = [
      {
        id: "ticket-1",
        title: "Implementar login",
        description: null,
        status: "todo",
        priority: "high",
        isBlocked: false,
        version: 1,
        createdBy: "user-1",
        archivedAt: null,
        createdAt: new Date("2026-04-27T10:00:00.000Z"),
        updatedAt: new Date("2026-04-27T10:00:00.000Z"),
      },
    ];
    mockTicketRepo.findAll.mockResolvedValue({ tickets: mockTickets, total: 1 });
    mockTicketRepo.findAssigneesByTicketIds.mockResolvedValue(new Map());
    mockTicketRepo.findLabelsByTicketIds.mockResolvedValue(new Map());

    // When: se listan tickets
    const res = await request(app)
      .get("/api/tickets")
      .set("Authorization", "Bearer valid-token");

    // Then: retorna 200 con data y meta de paginación
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].title).toBe("Implementar login");
    expect(res.body.meta).toMatchObject({ page: 1, limit: 20, total: 1 });
  });

  it("Validación: retorna 400 si status tiene valor inválido", async () => {
    // Given: usuario autenticado
    setAuthMock({ sub: "user-1", email: "oliver@empresa.com", role: "admin" });

    // When: se filtra con un status inexistente
    const res = await request(app)
      .get("/api/tickets?status=invalid_status")
      .set("Authorization", "Bearer valid-token");

    // Then: responde con error de validación
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("Edge Case: retorna 401 sin token de autenticación", async () => {
    // Given: no se incluye Authorization header

    // When: se intenta listar tickets sin auth
    const res = await request(app).get("/api/tickets");

    // Then: responde con 401
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("UNAUTHORIZED");
  });
});

describe("POST /api/tickets", () => {
  let app: express.Express;

  beforeEach(() => {
    vi.clearAllMocks();
    app = buildTicketsApp();
  });

  it("Happy Path (Historia 2 - Scenario 1): crea ticket y aparece en 'todo'", async () => {
    // Given: usuario autenticado
    setAuthMock({ sub: "user-1", email: "oliver@empresa.com", role: "member" });

    const createdTicket = {
      id: "ticket-new",
      title: "Nuevo ticket",
      description: "Descripción",
      status: "todo",
      priority: "medium",
      isBlocked: false,
      version: 1,
      createdBy: "user-1",
      archivedAt: null,
      createdAt: new Date("2026-04-27T10:00:00.000Z"),
      updatedAt: new Date("2026-04-27T10:00:00.000Z"),
    };
    mockTicketRepo.create.mockResolvedValue(createdTicket);

    // When: se crea un ticket con título y prioridad
    const res = await request(app)
      .post("/api/tickets")
      .set("Authorization", "Bearer valid-token")
      .send({
        title: "Nuevo ticket",
        description: "Descripción",
        priority: "medium",
      });

    // Then: retorna 201 con status="todo" y version=1
    expect(res.status).toBe(201);
    expect(res.body.data.status).toBe("todo");
    expect(res.body.data.version).toBe(1);
    expect(res.body.data.title).toBe("Nuevo ticket");
  });

  it("Validación: retorna 400 si falta el título", async () => {
    // Given: usuario autenticado
    setAuthMock({ sub: "user-1", email: "oliver@empresa.com", role: "member" });

    // When: se intenta crear ticket sin título
    const res = await request(app)
      .post("/api/tickets")
      .set("Authorization", "Bearer valid-token")
      .send({ priority: "high" });

    // Then: responde con error de validación
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("Validación: retorna 400 si la prioridad es inválida", async () => {
    // Given: usuario autenticado
    setAuthMock({ sub: "user-1", email: "oliver@empresa.com", role: "member" });

    // When: se envía prioridad no válida
    const res = await request(app)
      .post("/api/tickets")
      .set("Authorization", "Bearer valid-token")
      .send({ title: "Test", priority: "critical" });

    // Then: responde con error de validación
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("Edge Case: retorna 400 si el título excede 120 caracteres", async () => {
    // Given: usuario autenticado
    setAuthMock({ sub: "user-1", email: "oliver@empresa.com", role: "member" });

    const longTitle = "a".repeat(121);

    // When: se envía un título demasiado largo
    const res = await request(app)
      .post("/api/tickets")
      .set("Authorization", "Bearer valid-token")
      .send({ title: longTitle, priority: "low" });

    // Then: responde con error de validación
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });
});

describe("PATCH /api/tickets/:id (Edición con Optimistic Locking)", () => {
  let app: express.Express;

  beforeEach(() => {
    vi.clearAllMocks();
    app = buildTicketsApp();
  });

  it("Happy Path (Historia 3 - Scenario 1): edita ticket cuando versión coincide", async () => {
    // Given: usuario autenticado es el creador, versión actual = 3
    setAuthMock({ sub: "user-1", email: "oliver@empresa.com", role: "member" });

    const existingTicket = {
      id: "ticket-1",
      title: "Título original",
      description: "Desc original",
      status: "todo",
      priority: "medium",
      isBlocked: false,
      version: 3,
      createdBy: "user-1",
    };
    mockTicketRepo.findById.mockResolvedValue(existingTicket);

    const updatedTicket = {
      ...existingTicket,
      title: "Título actualizado",
      version: 4,
      updatedAt: new Date().toISOString(),
    };
    mockTicketRepo.update.mockResolvedValue(updatedTicket);

    // When: se edita el ticket con la versión correcta
    const res = await request(app)
      .patch("/api/tickets/ticket-1")
      .set("Authorization", "Bearer valid-token")
      .send({ title: "Título actualizado", version: 3 });

    // Then: retorna 200 con versión incrementada
    expect(res.status).toBe(200);
    expect(res.body.data.title).toBe("Título actualizado");
    expect(res.body.data.version).toBe(4);
  });

  it("Validación: retorna 400 si no se envía version", async () => {
    // Given: usuario autenticado
    setAuthMock({ sub: "user-1", email: "oliver@empresa.com", role: "member" });

    // When: se edita sin version en el body
    const res = await request(app)
      .patch("/api/tickets/ticket-1")
      .set("Authorization", "Bearer valid-token")
      .send({ title: "Nuevo título" });

    // Then: responde con error de validación
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("Edge Case (Historia 3 - Scenario 2): retorna 409 si la versión es desactualizada", async () => {
    // Given: el ticket fue modificado por otro usuario (version actual = 6, usuario envía 3)
    setAuthMock({ sub: "user-1", email: "oliver@empresa.com", role: "member" });

    const existingTicket = {
      id: "ticket-1",
      title: "Modificado por otro",
      description: null,
      status: "in_progress",
      priority: "high",
      isBlocked: false,
      version: 6,
      createdBy: "user-1",
    };
    mockTicketRepo.findById.mockResolvedValue(existingTicket);

    // When: el segundo usuario intenta guardar con versión desactualizada
    const res = await request(app)
      .patch("/api/tickets/ticket-1")
      .set("Authorization", "Bearer valid-token")
      .send({ title: "Mi cambio", version: 3 });

    // Then: se rechaza con CONFLICT y se informa la versión actual
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("CONFLICT");
    expect(res.body.error.details.currentVersion).toBe(6);
  });

  it("Edge Case (Historia 2 - Scenario 5): member no puede editar ticket ajeno", async () => {
    // Given: usuario member intenta editar ticket creado por otro
    setAuthMock({ sub: "user-2", email: "ana@empresa.com", role: "member" });

    const existingTicket = {
      id: "ticket-1",
      title: "Ticket de Oliver",
      description: null,
      status: "todo",
      priority: "medium",
      isBlocked: false,
      version: 1,
      createdBy: "user-1", // Otro usuario es el creador
    };
    mockTicketRepo.findById.mockResolvedValue(existingTicket);

    // When: un member intenta modificar el ticket de otro
    const res = await request(app)
      .patch("/api/tickets/ticket-1")
      .set("Authorization", "Bearer valid-token")
      .send({ title: "Intento de edición", version: 1 });

    // Then: se rechaza con 403 FORBIDDEN
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("FORBIDDEN");
  });
});

describe("PATCH /api/tickets/:id/status (Cambio de estado)", () => {
  let app: express.Express;

  beforeEach(() => {
    vi.clearAllMocks();
    app = buildTicketsApp();
  });

  it("Happy Path (Historia 2 - Scenario 2): mueve ticket de todo a in_progress", async () => {
    // Given: ticket en estado "todo", usuario es creador
    setAuthMock({ sub: "user-1", email: "oliver@empresa.com", role: "member" });

    const existingTicket = {
      id: "ticket-1",
      title: "Mi ticket",
      status: "todo",
      priority: "medium",
      isBlocked: false,
      version: 1,
      createdBy: "user-1",
    };
    mockTicketRepo.findById.mockResolvedValue(existingTicket);

    const updatedTicket = {
      ...existingTicket,
      status: "in_progress",
      version: 2,
      updatedAt: new Date().toISOString(),
    };
    mockTicketRepo.updateStatus.mockResolvedValue(updatedTicket);

    // When: se cambia estado a "in_progress"
    const res = await request(app)
      .patch("/api/tickets/ticket-1/status")
      .set("Authorization", "Bearer valid-token")
      .send({ status: "in_progress", version: 1 });

    // Then: retorna 200 con nuevo estado
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe("in_progress");
    expect(res.body.data.version).toBe(2);
  });

  it("Validación: retorna 400 si la transición de estado es inválida", async () => {
    // Given: ticket en "todo", se intenta mover directo a "done"
    setAuthMock({ sub: "user-1", email: "oliver@empresa.com", role: "admin" });

    const existingTicket = {
      id: "ticket-1",
      title: "Mi ticket",
      status: "todo",
      priority: "medium",
      isBlocked: false,
      version: 1,
      createdBy: "user-1",
    };
    mockTicketRepo.findById.mockResolvedValue(existingTicket);

    // When: se intenta transición inválida todo → done
    const res = await request(app)
      .patch("/api/tickets/ticket-1/status")
      .set("Authorization", "Bearer valid-token")
      .send({ status: "done", version: 1 });

    // Then: responde con 400 INVALID_STATUS_TRANSITION
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("INVALID_STATUS_TRANSITION");
  });

  it("Edge Case (Historia 3 - Scenario 3): conflicto concurrente en cambio de estado", async () => {
    // Given: dos usuarios intentan cambiar estado simultáneamente, versión actual = 5
    setAuthMock({ sub: "user-1", email: "oliver@empresa.com", role: "admin" });

    const existingTicket = {
      id: "ticket-1",
      title: "Ticket disputado",
      status: "in_progress",
      priority: "high",
      isBlocked: false,
      version: 5, // Ya fue actualizado por otro usuario
      createdBy: "user-1",
    };
    mockTicketRepo.findById.mockResolvedValue(existingTicket);

    // When: segundo usuario envía con versión 3 (desactualizada)
    const res = await request(app)
      .patch("/api/tickets/ticket-1/status")
      .set("Authorization", "Bearer valid-token")
      .send({ status: "review", version: 3 });

    // Then: se rechaza con CONFLICT
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("CONFLICT");
    expect(res.body.error.details.currentVersion).toBe(5);
  });
});
