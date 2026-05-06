import type {
  ITicketRepository,
  TicketFilters,
} from "../../../domain/tickets/repositories/ticket.repository.js";
import type { TicketDTO, ApiResponse, PaginationMeta } from "../../../shared/types/index.js";

interface ListTicketsInput {
  filters: TicketFilters;
  page: number;
  limit: number;
}

export class ListTicketsUseCase {
  constructor(private readonly ticketRepo: ITicketRepository) {}

  async execute(
    input: ListTicketsInput,
  ): Promise<ApiResponse<TicketDTO[]>> {
    const { tickets, total } = await this.ticketRepo.findAll(
      input.filters,
      input.page,
      input.limit,
    );

    const ticketIds = tickets.map((t) => t.id);

    // Fetch assignees and labels in parallel
    const [assigneesMap, labelsMap] = await Promise.all([
      this.ticketRepo.findAssigneesByTicketIds(ticketIds),
      this.ticketRepo.findLabelsByTicketIds(ticketIds),
    ]);

    const data: TicketDTO[] = tickets.map((t) => ({
      id: t.id,
      title: t.title,
      description: t.description,
      status: t.status,
      priority: t.priority,
      isBlocked: t.isBlocked,
      version: t.version,
      createdBy: t.createdBy,
      assignees: (assigneesMap.get(t.id) ?? []).map((a) => ({
        id: a.id,
        name: a.name,
        email: "",
        avatarUrl: a.avatarUrl,
        role: "member" as const,
        isActive: true,
        createdAt: "",
        updatedAt: "",
      })),
      labels: labelsMap.get(t.id) ?? [],
      archivedAt: t.archivedAt?.toISOString() ?? null,
      createdAt: t.createdAt.toISOString(),
      updatedAt: t.updatedAt.toISOString(),
    }));

    const meta: PaginationMeta = {
      page: input.page,
      limit: input.limit,
      total,
    };

    return { data, meta };
  }
}
