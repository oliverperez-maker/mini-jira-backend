import type { Ticket } from "../entities/ticket.entity.js";
import { TicketStatus } from "../value-objects/ticket-status.vo.js";

/**
 * Ticket Aggregate Root
 * Controla invariantes de status transitions, assignees, labels y blocked flag.
 */
export class TicketAggregate {
  constructor(private ticket: Ticket) {}

  changeStatus(newStatus: string): void {
    const current = TicketStatus.create(this.ticket.status);
    const next = TicketStatus.create(newStatus);

    if (!current.canTransitionTo(next.value)) {
      throw new Error(
        `Invalid transition: ${current.value} → ${next.value}`,
      );
    }

    this.ticket.status = next.value;
  }

  toggleBlocked(): void {
    if (this.ticket.status === "done") {
      throw new Error("Cannot block a ticket in 'done' status");
    }
    this.ticket.isBlocked = !this.ticket.isBlocked;
  }

  archive(): void {
    if (this.ticket.isArchived()) {
      throw new Error("Ticket is already archived");
    }
    this.ticket.archivedAt = new Date();
  }

  getTicket(): Ticket {
    return this.ticket;
  }
}
