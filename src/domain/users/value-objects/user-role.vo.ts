const VALID_ROLES = ["admin", "member"] as const;
export type UserRoleValue = (typeof VALID_ROLES)[number];

export class UserRole {
  private constructor(public readonly value: UserRoleValue) {}

  static create(role: string): UserRole {
    if (!VALID_ROLES.includes(role as UserRoleValue)) {
      throw new Error(`Invalid role: ${role}`);
    }
    return new UserRole(role as UserRoleValue);
  }

  isAdmin(): boolean {
    return this.value === "admin";
  }
}
