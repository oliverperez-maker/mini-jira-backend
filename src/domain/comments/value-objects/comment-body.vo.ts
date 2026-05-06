const MAX_BODY_LENGTH = 10_000;

export class CommentBody {
  private constructor(public readonly value: string) {}

  static create(body: string): CommentBody {
    const trimmed = body.trim();
    if (trimmed.length === 0) {
      throw new Error("Comment body cannot be empty");
    }
    if (trimmed.length > MAX_BODY_LENGTH) {
      throw new Error(`Comment body exceeds ${MAX_BODY_LENGTH} characters`);
    }
    return new CommentBody(trimmed);
  }

  extractMentions(): string[] {
    const matches = this.value.match(/@(\w+)/g);
    return matches ? matches.map((m) => m.slice(1)) : [];
  }
}
