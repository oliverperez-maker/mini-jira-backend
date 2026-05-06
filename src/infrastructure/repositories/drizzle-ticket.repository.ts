import { eq, and, sql, isNull, gte, lte, inArray, count } from "drizzle-orm";
import { db } from "../db/connection.js";
import { tickets } from "../db/schema/tickets.schema.js";
import { ticketAssignees } from "../db/schema/ticket-assignees.schema.js";
import { ticketLabels } from "../db/schema/ticket-labels.schema.js";
import { users } from "../db/schema/users.schema.js";
import type {
  ITicketRepository,
  TicketFilters,
  CreateTicketInput,
  TicketRow,
} from "../../domain/tickets/repositories/ticket.repository.js";

export class DrizzleTicketRepository implements ITicketRepository {
  async findAll(
    filters: TicketFilters,
    page: number,
    limit: number,
  ): Promise<{ tickets: TicketRow[]; total: number }> {
    const conditions = [isNull(tickets.archivedAt)];

    if (filters.status) {
      conditions.push(
        eq(tickets.status, filters.status as "todo" | "in_progress" | "review" | "done"),
      );
    }
    if (filters.priority) {
      conditions.push(
        eq(tickets.priority, filters.priority as "low" | "medium" | "high"),
      );
    }
    if (filters.createdFrom) {
      conditions.push(gte(tickets.createdAt, new Date(filters.createdFrom)));
    }
    if (filters.createdTo) {
      conditions.push(
        lte(tickets.createdAt, new Date(filters.createdTo + "T23:59:59.999Z")),
      );
    }

    // Sub-filter by assignee: get ticket IDs first
    if (filters.assigneeId) {
      const assignedRows = await db
        .select({ ticketId: ticketAssignees.ticketId })
        .from(ticketAssignees)
        .where(eq(ticketAssignees.userId, filters.assigneeId));

      const ticketIds = assignedRows.map((r) => r.ticketId);
      if (ticketIds.length === 0) {
        return { tickets: [], total: 0 };
      }
      conditions.push(inArray(tickets.id, ticketIds));
    }

    // Sub-filter by label: get ticket IDs first
    if (filters.label) {
      const labelRows = await db
        .select({ ticketId: ticketLabels.ticketId })
        .from(ticketLabels)
        .where(eq(ticketLabels.label, filters.label));

      const ticketIds = labelRows.map((r) => r.ticketId);
      if (ticketIds.length === 0) {
        return { tickets: [], total: 0 };
      }
      conditions.push(inArray(tickets.id, ticketIds));
    }

    const where = and(...conditions);
    const offset = (page - 1) * limit;

    const [rows, totalResult] = await Promise.all([
      db
        .select()
        .from(tickets)
        .where(where)
        .orderBy(tickets.createdAt)
        .limit(limit)
        .offset(offset),
      db
        .select({ count: count() })
        .from(tickets)
        .where(where),
    ]);

    return {
      tickets: rows as TicketRow[],
      total: totalResult[0]?.count ?? 0,
    };
  }

  async create(data: CreateTicketInput): Promise<TicketRow> {
    const [row] = await db
      .insert(tickets)
      .values({
        title: data.title,
        description: data.description,
        priority: data.priority,
        createdBy: data.createdBy,
      })
      .returning();

    return row as TicketRow;
  }

  async findAssigneesByTicketIds(
    ticketIds: string[],
  ): Promise<Map<string, { id: string; name: string; avatarUrl: string | null }[]>> {
    const map = new Map<string, { id: string; name: string; avatarUrl: string | null }[]>();
    if (ticketIds.length === 0) return map;

    const rows = await db
      .select({
        ticketId: ticketAssignees.ticketId,
        userId: users.id,
        name: users.name,
        avatarUrl: users.avatarUrl,
      })
      .from(ticketAssignees)
      .innerJoin(users, eq(ticketAssignees.userId, users.id))
      .where(inArray(ticketAssignees.ticketId, ticketIds));

    for (const row of rows) {
      const list = map.get(row.ticketId) ?? [];
      list.push({ id: row.userId, name: row.name, avatarUrl: row.avatarUrl });
      map.set(row.ticketId, list);
    }

    return map;
  }

  async findLabelsByTicketIds(
    ticketIds: string[],
  ): Promise<Map<string, string[]>> {
    const map = new Map<string, string[]>();
    if (ticketIds.length === 0) return map;

    const rows = await db
      .select({
        ticketId: ticketLabels.ticketId,
        label: ticketLabels.label,
      })
      .from(ticketLabels)
      .where(inArray(ticketLabels.ticketId, ticketIds));

    for (const row of rows) {
      const list = map.get(row.ticketId) ?? [];
      list.push(row.label);
      map.set(row.ticketId, list);
    }

    return map;
  }
}
