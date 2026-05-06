import type { Request, Response, NextFunction } from "express";
import { ListTicketsUseCase } from "../../../application/use-cases/tickets/list-tickets.use-case.js";
import { CreateTicketUseCase } from "../../../application/use-cases/tickets/create-ticket.use-case.js";
import { DrizzleTicketRepository } from "../../../infrastructure/repositories/drizzle-ticket.repository.js";
import { parseOffsetPagination } from "../../../shared/utils/pagination.js";
import type { TicketFilters } from "../../../domain/tickets/repositories/ticket.repository.js";
import { db } from "../../../infrastructure/db/connection.js";
import { users } from "../../../infrastructure/db/schema/users.schema.js";
import { ticketAssignees } from "../../../infrastructure/db/schema/ticket-assignees.schema.js";
import { eq, inArray } from "drizzle-orm";

const ticketRepo = new DrizzleTicketRepository();

export async function listTickets(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { page, limit } = parseOffsetPagination(req.query as Record<string, string>);

    const filters: TicketFilters = {
      status: req.query.status as string | undefined,
      priority: req.query.priority as string | undefined,
      assigneeId: req.query.assignee_id as string | undefined,
      label: req.query.label as string | undefined,
      createdFrom: req.query.created_from as string | undefined,
      createdTo: req.query.created_to as string | undefined,
    };

    const useCase = new ListTicketsUseCase(ticketRepo);
    const result = await useCase.execute({ filters, page, limit });

    // Resolve createdBy UUIDs to UserSummary objects
    const creatorIds = [...new Set(result.data.map((t) => t.createdBy as string))];
    const creators = creatorIds.length > 0
      ? await db.select().from(users).where(inArray(users.id, creatorIds))
      : [];
    const creatorMap = new Map(creators.map((u) => [u.id, u]));

    // Return flat array as the frontend expects (no data/meta wrapper)
    const tickets = result.data.map((t) => {
      const creator = creatorMap.get(t.createdBy as string);
      return {
        ...t,
        createdBy: creator
          ? { id: creator.id, name: creator.name, email: creator.email, role: creator.role }
          : { id: t.createdBy, name: "Unknown", email: "", role: "member" as const },
      };
    });

    res.status(200).json(tickets);
  } catch (err) {
    next(err);
  }
}

export async function createTicket(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = (req as any).user;
    if (!user?.sub) {
      res.status(401).json({
        error: { code: "UNAUTHORIZED", message: "Authentication required" },
      });
      return;
    }

    const useCase = new CreateTicketUseCase(ticketRepo);
    const result = await useCase.execute({
      title: req.body.title,
      description: req.body.description ?? null,
      priority: req.body.priority,
      createdBy: user.sub,
    });

    const ticket = result.data;

    // Handle assigneeIds if provided
    const assigneeIds: string[] = req.body.assigneeIds ?? [];
    if (assigneeIds.length > 0) {
      await db.insert(ticketAssignees).values(
        assigneeIds.map((userId: string) => ({
          ticketId: ticket.id,
          userId,
        })),
      );
    }

    // Handle labels if provided
    if (req.body.labels?.length > 0) {
      const { ticketLabels } = await import("../../../infrastructure/db/schema/ticket-labels.schema.js");
      await db.insert(ticketLabels).values(
        req.body.labels.map((label: string) => ({
          ticketId: ticket.id,
          label,
        })),
      );
    }

    // Resolve creator
    const [creator] = await db.select().from(users).where(eq(users.id, user.sub)).limit(1);

    // Resolve assignees
    const assignees = assigneeIds.length > 0
      ? await db.select().from(users).where(inArray(users.id, assigneeIds))
      : [];

    res.status(201).json({
      ...ticket,
      createdBy: creator
        ? { id: creator.id, name: creator.name, email: creator.email, role: creator.role }
        : { id: user.sub, name: "Unknown", email: "", role: "member" },
      assignees: assignees.map((a) => ({
        id: a.id, name: a.name, email: a.email, role: a.role,
      })),
      labels: req.body.labels ?? [],
    });
  } catch (err) {
    next(err);
  }
}
