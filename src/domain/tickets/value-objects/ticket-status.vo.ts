const VALID_STATUSES = ["todo", "in_progress", "review", "done"] as const;
export type TicketStatusValue = (typeof VALID_STATUSES)[number];

const VALID_TRANSITIONS: Record<TicketStatusValue, TicketStatusValue[]> = {
  todo: ["in_progress"],
  in_progress: ["review", "todo"],
  review: ["done", "in_progress"],
  done: [],
};

export class TicketStatus {
  private constructor(public readonly value: TicketStatusValue) {}

  static create(status: string): TicketStatus {
    if (!VALID_STATUSES.includes(status as TicketStatusValue)) {
      throw new Error(`Invalid status: ${status}`);
    }
    return new TicketStatus(status as TicketStatusValue);
  }

  canTransitionTo(next: TicketStatusValue): boolean {
    return VALID_TRANSITIONS[this.value].includes(next);
  }

  static validTransitionsFrom(status: TicketStatusValue): TicketStatusValue[] {
    return VALID_TRANSITIONS[status];
  }
}
