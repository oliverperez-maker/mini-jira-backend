export class Notification {
  constructor(
    public readonly id: string,
    public type: "ticket_assigned" | "comment_added" | "mention",
    public recipientId: string,
    public ticketId: string,
    public commentId: string | null,
    public status: "pending" | "sent" | "failed" | "cancelled",
    public attempts: number,
    public lastAttemptAt: Date | null,
    public sentAt: Date | null,
    public readonly createdAt: Date,
  ) {}

  canRetry(): boolean {
    return this.status === "pending" && this.attempts < 3;
  }

  markSent(): void {
    this.status = "sent";
    this.sentAt = new Date();
  }

  markFailed(): void {
    this.attempts += 1;
    this.lastAttemptAt = new Date();
    if (this.attempts >= 3) {
      this.status = "failed";
    }
  }

  cancel(): void {
    this.status = "cancelled";
  }
}
