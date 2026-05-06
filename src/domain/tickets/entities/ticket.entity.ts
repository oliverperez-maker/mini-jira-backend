export class Ticket {
  constructor(
    public readonly id: string,
    public title: string,
    public description: string | null,
    public status: "todo" | "in_progress" | "review" | "done",
    public priority: "low" | "medium" | "high",
    public isBlocked: boolean,
    public version: number,
    public readonly createdBy: string,
    public archivedAt: Date | null,
    public readonly createdAt: Date,
    public updatedAt: Date,
  ) {}

  isArchived(): boolean {
    return this.archivedAt !== null;
  }
}
