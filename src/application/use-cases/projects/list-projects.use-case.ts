import type { IProjectRepository } from "../../../domain/projects/repositories/project.repository.js";
import type { ApiResponse, ProjectDTO } from "../../../shared/types/index.js";

export class ListProjectsUseCase {
  constructor(private readonly projectRepo: IProjectRepository) {}

  async execute(archived = false): Promise<ApiResponse<ProjectDTO[]>> {
    const projects = await this.projectRepo.findAll(archived);
    const projectIds = projects.map((p) => p.id);

    const ticketCountMap = await this.projectRepo.countTicketsByProjectIds(projectIds);

    const data: ProjectDTO[] = projects.map((p) => ({
      id: p.id,
      name: p.name,
      description: p.description,
      ownerId: p.ownerId,
      isArchived: p.isArchived,
      ticketCount: ticketCountMap.get(p.id) ?? 0,
      createdAt: p.createdAt.toISOString(),
      updatedAt: p.updatedAt.toISOString(),
    }));

    return { data };
  }
}
