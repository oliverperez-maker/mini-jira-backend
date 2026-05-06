const VALID_PRIORITIES = ["low", "medium", "high"] as const;
export type TicketPriorityValue = (typeof VALID_PRIORITIES)[number];

export class TicketPriority {
  private constructor(public readonly value: TicketPriorityValue) {}

  static create(priority: string): TicketPriority {
    if (!VALID_PRIORITIES.includes(priority as TicketPriorityValue)) {
      throw new Error(`Invalid priority: ${priority}`);
    }
    return new TicketPriority(priority as TicketPriorityValue);
  }
}
