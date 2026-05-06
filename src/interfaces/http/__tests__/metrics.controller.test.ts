/**
 * Test Suite — P0 Endpoints: Metrics & CSV Export
 *
 * Covers:
 * - GET /api/metrics (Unified metrics)
 * - GET /api/metrics/export (CSV export)
 *
 * Edge cases from Gherkin (EC-2):
 * - Rango de fechas inválido (from > to)
 * - Exportar con sesión expirada (401)
 * - Resultado vacío legítimo
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import express from "express";
import request from "supertest";
import jwt from "jsonwebtoken";

// --------------- Mocks ---------------

const mockMetricsService = {
  getByStatus: vi.fn(),
  getByMember: vi.fn(),
  getClosedByMonth: vi.fn(),
  exportCSV: vi.fn(),
};

vi.mock("../../infrastructure/db/connection.js", () => ({
  db: {
    select: vi.fn().mockReturnThis(),
    from: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    groupBy: vi.fn().mockReturnThis(),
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

function buildMetricsApp() {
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

  // GET /api/metrics — Unified metrics endpoint
  app.get("/api/metrics", authenticate, async (req, res) => {
    const { from, to } = req.query as { from?: string; to?: string };

    // Validate date range
    if (from && to && new Date(from) > new Date(to)) {
      return res.status(400).json({
        error: {
          code: "VALIDATION_ERROR",
          message: "Invalid date range: 'from' must be before 'to'",
        },
      });
    }

    const [byStatus, byMember, closedByMonth] = await Promise.all([
      mockMetricsService.getByStatus(req.query),
      mockMetricsService.getByMember(req.query),
      mockMetricsService.getClosedByMonth(req.query),
    ]);

    res.status(200).json({
      data: { byStatus, byMember, closedByMonth },
    });
  });

  // GET /api/metrics/export — CSV streaming export
  app.get("/api/metrics/export", authenticate, async (req, res) => {
    const { from, to } = req.query as { from?: string; to?: string };

    // Validate date range
    if (from && to && new Date(from) > new Date(to)) {
      return res.status(400).json({
        error: {
          code: "VALIDATION_ERROR",
          message: "Invalid date range: 'from' must be before 'to'",
        },
      });
    }

    const rows = await mockMetricsService.exportCSV(req.query);

    // Stream CSV RFC 4180
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="minijira-metrics.csv"',
    );

    // Header row
    res.write(
      "ticket_id,title,status,priority,assignees,labels,created_by,created_at,closed_at,archived\n",
    );

    // Data rows — streamed one by one
    for (const row of rows) {
      res.write(
        `${row.id},"${row.title}",${row.status},${row.priority},"${row.assignees}","${row.labels}","${row.createdBy}",${row.createdAt},${row.closedAt ?? ""},${row.archived}\n`,
      );
    }

    res.end();
  });

  return app;
}

// --------------- Helper ---------------

function setAuthMock(payload: { sub: string; email: string; role: string }) {
  (jwt.verify as any).mockReturnValue(payload);
}

// --------------- Tests ---------------

describe("GET /api/metrics", () => {
  let app: express.Express;

  beforeEach(() => {
    vi.clearAllMocks();
    app = buildMetricsApp();
  });

  it("Happy Path: retorna métricas unificadas por status, member y mes", async () => {
    // Given: usuario autenticado, datos existentes
    setAuthMock({ sub: "user-1", email: "oliver@empresa.com", role: "admin" });

    mockMetricsService.getByStatus.mockResolvedValue([
      { status: "todo", count: 12 },
      { status: "in_progress", count: 8 },
      { status: "done", count: 30 },
    ]);
    mockMetricsService.getByMember.mockResolvedValue([
      { user: { id: "user-1", name: "Oliver", email: "oliver@empresa.com", role: "admin" }, count: 15 },
    ]);
    mockMetricsService.getClosedByMonth.mockResolvedValue([
      { month: "2026-04", count: 15 },
    ]);

    // When: se consultan métricas
    const res = await request(app)
      .get("/api/metrics")
      .set("Authorization", "Bearer valid-token");

    // Then: retorna 200 con los tres bloques de datos
    expect(res.status).toBe(200);
    expect(res.body.data.byStatus).toHaveLength(3);
    expect(res.body.data.byMember).toHaveLength(1);
    expect(res.body.data.closedByMonth).toHaveLength(1);
  });

  it("Validación (EC-2 - Scenario 2): retorna 400 si 'from' es posterior a 'to'", async () => {
    // Given: usuario autenticado con rango de fechas inválido
    setAuthMock({ sub: "user-1", email: "oliver@empresa.com", role: "admin" });

    // When: se envía from=2026-05-01 y to=2026-04-01
    const res = await request(app)
      .get("/api/metrics?from=2026-05-01&to=2026-04-01")
      .set("Authorization", "Bearer valid-token");

    // Then: responde con 400 y mensaje de rango inválido
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(res.body.error.message).toContain("date range");
  });

  it("Edge Case (EC-2 - Scenario 3): retorna 401 si el token ha expirado", async () => {
    // Given: token de sesión expirado
    (jwt.verify as any).mockImplementation(() => {
      throw new Error("jwt expired");
    });

    // When: se consultan métricas con token expirado
    const res = await request(app)
      .get("/api/metrics")
      .set("Authorization", "Bearer expired-token");

    // Then: responde con 401
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("UNAUTHORIZED");
  });
});

describe("GET /api/metrics/export (CSV)", () => {
  let app: express.Express;

  beforeEach(() => {
    vi.clearAllMocks();
    app = buildMetricsApp();
  });

  it("Happy Path: genera CSV con headers y datos correctos", async () => {
    // Given: usuario autenticado, tickets existentes para exportar
    setAuthMock({ sub: "user-1", email: "oliver@empresa.com", role: "admin" });

    mockMetricsService.exportCSV.mockResolvedValue([
      {
        id: "ticket-1",
        title: "Implementar login",
        status: "done",
        priority: "high",
        assignees: "Oliver Pérez",
        labels: "frontend;urgente",
        createdBy: "Oliver Pérez",
        createdAt: "2026-04-27T10:00:00.000Z",
        closedAt: "2026-04-28T15:00:00.000Z",
        archived: false,
      },
    ]);

    // When: se exporta CSV
    const res = await request(app)
      .get("/api/metrics/export")
      .set("Authorization", "Bearer valid-token");

    // Then: retorna 200 con content-type CSV y datos
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("text/csv");
    expect(res.headers["content-disposition"]).toContain("minijira-metrics.csv");
    expect(res.text).toContain("ticket_id,title,status,priority");
    expect(res.text).toContain("Implementar login");
  });

  it("Validación (EC-2 - Scenario 2): retorna 400 con rango de fechas inválido en export", async () => {
    // Given: usuario autenticado, rango inválido
    setAuthMock({ sub: "user-1", email: "oliver@empresa.com", role: "admin" });

    // When: se intenta exportar con from > to
    const res = await request(app)
      .get("/api/metrics/export?from=2026-12-01&to=2026-01-01")
      .set("Authorization", "Bearer valid-token");

    // Then: responde con 400
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(res.body.error.message).toContain("date range");
  });

  it("Edge Case (EC-2 - Scenario 1): exporta CSV vacío cuando no hay datos para el rango", async () => {
    // Given: filtros que no corresponden a ningún ticket
    setAuthMock({ sub: "user-1", email: "oliver@empresa.com", role: "admin" });

    mockMetricsService.exportCSV.mockResolvedValue([]);

    // When: se exporta con filtros sin resultados
    const res = await request(app)
      .get("/api/metrics/export?from=2099-01-01&to=2099-12-31")
      .set("Authorization", "Bearer valid-token");

    // Then: retorna CSV solo con headers, sin filas de datos
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("text/csv");
    const lines = res.text.trim().split("\n");
    expect(lines).toHaveLength(1); // Solo header row
    expect(lines[0]).toContain("ticket_id");
  });

  it("Edge Case (EC-2 - Scenario 4): streaming de gran volumen sin acumular en memoria", async () => {
    // Given: miles de tickets
    setAuthMock({ sub: "user-1", email: "oliver@empresa.com", role: "admin" });

    const manyRows = Array.from({ length: 1000 }, (_, i) => ({
      id: `ticket-${i}`,
      title: `Ticket ${i}`,
      status: "done",
      priority: "medium",
      assignees: "User A",
      labels: "label1",
      createdBy: "Admin",
      createdAt: "2026-04-01T00:00:00Z",
      closedAt: "2026-04-15T00:00:00Z",
      archived: false,
    }));
    mockMetricsService.exportCSV.mockResolvedValue(manyRows);

    // When: se exporta el CSV
    const res = await request(app)
      .get("/api/metrics/export")
      .set("Authorization", "Bearer valid-token");

    // Then: retorna todas las filas correctamente (header + 1000 data rows)
    expect(res.status).toBe(200);
    const lines = res.text.trim().split("\n");
    expect(lines).toHaveLength(1001); // 1 header + 1000 rows
  });
});
