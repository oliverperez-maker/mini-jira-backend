import type { IProjectRepository } from "../../../domain/projects/repositories/project.repository.js";
import type { ApiResponse, ProjectDTO } from "../../../shared/types/index.js";

interface CreateProjectRequest {
  name: string;
  description?: string | null;
  ownerId: string;
}

export class CreateProjectUseCase {
  constructor(private readonly projectRepo: IProjectRepository) {}

  async execute(input: CreateProjectRequest): Promise<ApiResponse<ProjectDTO>> {
    const row = await this.projectRepo.create({
      name: input.name.trim(),
      description: input.description?.trim() || null,
      ownerId: input.ownerId,
    });

    const data: ProjectDTO = {
      id: row.id,
      name: row.name,
      description: row.description,
      ownerId: row.ownerId,
      isArchived: row.isArchived,
      ticketCount: 0,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };

    return { data };
  }
}
