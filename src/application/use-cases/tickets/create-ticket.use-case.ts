import type {
  ITicketRepository,
  CreateTicketInput,
} from "../../../domain/tickets/repositories/ticket.repository.js";
import type { TicketDTO, ApiResponse } from "../../../shared/types/index.js";

interface CreateTicketRequest {
  title: string;
  description?: string | null;
  priority: "low" | "medium" | "high";
  createdBy: string;
}

export class CreateTicketUseCase {
  constructor(private readonly ticketRepo: ITicketRepository) {}

  async execute(input: CreateTicketRequest): Promise<ApiResponse<TicketDTO>> {
    const repoInput: CreateTicketInput = {
      title: input.title.trim(),
      description: input.description?.trim() || null,
      priority: input.priority,
      createdBy: input.createdBy,
    };

    const row = await this.ticketRepo.create(repoInput);

    const data: TicketDTO = {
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
      archivedAt: row.archivedAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };

    return { data };
  }
}
