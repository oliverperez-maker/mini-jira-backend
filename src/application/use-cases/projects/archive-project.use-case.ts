import type { IProjectRepository } from "../../../domain/projects/repositories/project.repository.js";

export class ArchiveProjectUseCase {
  constructor(private readonly projectRepo: IProjectRepository) {}

  async execute(id: string): Promise<boolean> {
    return this.projectRepo.archive(id);
  }
}
