export class Project {
  constructor(
    public readonly id: string,
    public name: string,
    public description: string | null,
    public readonly ownerId: string,
    public isArchived: boolean,
    public readonly createdAt: Date,
    public updatedAt: Date,
  ) {}

  archive(): void {
    this.isArchived = true;
  }
}
