export class User {
  constructor(
    public readonly id: string,
    public name: string,
    public email: string,
    public avatarUrl: string | null,
    public role: "admin" | "member",
    public isActive: boolean,
    public readonly createdAt: Date,
    public updatedAt: Date,
  ) {}
}
