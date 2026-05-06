import { eq, count, sql } from "drizzle-orm";
import { db } from "../db/connection.js";
import { projects } from "../db/schema/projects.schema.js";
import { tickets } from "../db/schema/tickets.schema.js";
import type {
  IProjectRepository,
  ProjectRow,
  CreateProjectInput,
  UpdateProjectInput,
} from "../../domain/projects/repositories/project.repository.js";

export class DrizzleProjectRepository implements IProjectRepository {
  async findAll(archived: boolean): Promise<ProjectRow[]> {
    const rows = await db
      .select()
      .from(projects)
      .where(eq(projects.isArchived, archived))
      .orderBy(projects.createdAt);

    return rows as ProjectRow[];
  }

  async findById(id: string): Promise<ProjectRow | null> {
    const [row] = await db
      .select()
      .from(projects)
      .where(eq(projects.id, id))
      .limit(1);

    return (row as ProjectRow) ?? null;
  }

  async create(data: CreateProjectInput): Promise<ProjectRow> {
    const [row] = await db
      .insert(projects)
      .values({
        name: data.name,
        description: data.description,
        ownerId: data.ownerId,
      })
      .returning();

    return row as ProjectRow;
  }

  async update(id: string, data: UpdateProjectInput): Promise<ProjectRow | null> {
    const values: Record<string, unknown> = {};
    if (data.name !== undefined) values.name = data.name;
    if (data.description !== undefined) values.description = data.description;

    if (Object.keys(values).length === 0) {
      return this.findById(id);
    }

    const [row] = await db
      .update(projects)
      .set(values)
      .where(eq(projects.id, id))
      .returning();

    return (row as ProjectRow) ?? null;
  }

  async archive(id: string): Promise<boolean> {
    const [row] = await db
      .update(projects)
      .set({ isArchived: true })
      .where(eq(projects.id, id))
      .returning({ id: projects.id });

    return !!row;
  }

  async countTicketsByProjectIds(
    projectIds: string[],
  ): Promise<Map<string, number>> {
    const map = new Map<string, number>();
    if (projectIds.length === 0) return map;

    const rows = await db
      .select({
        projectId: tickets.projectId,
        count: count(),
      })
      .from(tickets)
      .where(
        sql`${tickets.projectId} IN (${sql.join(
          projectIds.map((id) => sql`${id}`),
          sql`, `,
        )}) AND ${tickets.archivedAt} IS NULL`,
      )
      .groupBy(tickets.projectId);

    for (const row of rows) {
      if (row.projectId) {
        map.set(row.projectId, row.count);
      }
    }

    return map;
  }
}
