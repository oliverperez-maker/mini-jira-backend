import type { Ticket } from "../entities/ticket.entity.js";

export interface TicketFilters {
  status?: string;
  priority?: string;
  assigneeId?: string;
  label?: string;
  createdFrom?: string;
  createdTo?: string;
}

export interface CreateTicketInput {
  title: string;
  description: string | null;
  priority: "low" | "medium" | "high";
  createdBy: string;
}

export interface TicketRow {
  id: string;
  title: string;
  description: string | null;
  status: "todo" | "in_progress" | "review" | "done";
  priority: "low" | "medium" | "high";
  isBlocked: boolean;
  version: number;
  createdBy: string;
  archivedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface ITicketRepository {
  findAll(
    filters: TicketFilters,
    page: number,
    limit: number,
  ): Promise<{ tickets: TicketRow[]; total: number }>;

  create(data: CreateTicketInput): Promise<TicketRow>;

  findAssigneesByTicketIds(
    ticketIds: string[],
  ): Promise<Map<string, { id: string; name: string; avatarUrl: string | null }[]>>;

  findLabelsByTicketIds(
    ticketIds: string[],
  ): Promise<Map<string, string[]>>;
}
