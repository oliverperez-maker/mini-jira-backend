export interface ProjectRow {
  id: string;
  name: string;
  description: string | null;
  ownerId: string;
  isArchived: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateProjectInput {
  name: string;
  description: string | null;
  ownerId: string;
}

export interface UpdateProjectInput {
  name?: string;
  description?: string | null;
}

export interface IProjectRepository {
  findAll(archived: boolean): Promise<ProjectRow[]>;
  findById(id: string): Promise<ProjectRow | null>;
  create(data: CreateProjectInput): Promise<ProjectRow>;
  update(id: string, data: UpdateProjectInput): Promise<ProjectRow | null>;
  archive(id: string): Promise<boolean>;
  countTicketsByProjectIds(projectIds: string[]): Promise<Map<string, number>>;
}
