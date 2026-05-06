export class Comment {
  constructor(
    public readonly id: string,
    public readonly ticketId: string,
    public readonly authorId: string,
    public body: string,
    public archivedAt: Date | null,
    public readonly createdAt: Date,
  ) {}

  isArchived(): boolean {
    return this.archivedAt !== null;
  }
}
