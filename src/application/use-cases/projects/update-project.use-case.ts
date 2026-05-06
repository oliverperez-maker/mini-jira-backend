import type { IProjectRepository } from "../../../domain/projects/repositories/project.repository.js";
import type { ApiResponse, ProjectDTO } from "../../../shared/types/index.js";

interface UpdateProjectRequest {
  name?: string;
  description?: string | null;
}

export class UpdateProjectUseCase {
  constructor(private readonly projectRepo: IProjectRepository) {}

  async execute(
    id: string,
    input: UpdateProjectRequest,
  ): Promise<ApiResponse<ProjectDTO> | null> {
    const row = await this.projectRepo.update(id, {
      name: input.name?.trim(),
      description: input.description !== undefined ? (input.description?.trim() || null) : undefined,
    });

    if (!row) return null;

    const ticketCountMap = await this.projectRepo.countTicketsByProjectIds([id]);

    const data: ProjectDTO = {
      id: row.id,
      name: row.name,
      description: row.description,
      ownerId: row.ownerId,
      isArchived: row.isArchived,
      ticketCount: ticketCountMap.get(id) ?? 0,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };

    return { data };
  }
}
