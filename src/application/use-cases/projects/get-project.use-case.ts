import type { IProjectRepository } from "../../../domain/projects/repositories/project.repository.js";
import type { ApiResponse, ProjectDTO } from "../../../shared/types/index.js";

export class GetProjectUseCase {
  constructor(private readonly projectRepo: IProjectRepository) {}

  async execute(id: string): Promise<ApiResponse<ProjectDTO> | null> {
    const project = await this.projectRepo.findById(id);
    if (!project) return null;

    const ticketCountMap = await this.projectRepo.countTicketsByProjectIds([id]);

    const data: ProjectDTO = {
      id: project.id,
      name: project.name,
      description: project.description,
      ownerId: project.ownerId,
      isArchived: project.isArchived,
      ticketCount: ticketCountMap.get(id) ?? 0,
      createdAt: project.createdAt.toISOString(),
      updatedAt: project.updatedAt.toISOString(),
    };

    return { data };
  }
}
