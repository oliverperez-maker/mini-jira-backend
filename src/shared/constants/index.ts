export const TICKET_STATUSES = ["todo", "in_progress", "review", "done"] as const;
export const TICKET_PRIORITIES = ["low", "medium", "high"] as const;
export const USER_ROLES = ["admin", "member"] as const;
export const NOTIFICATION_TYPES = ["ticket_assigned", "comment_added", "mention"] as const;
export const NOTIFICATION_STATUSES = ["pending", "sent", "failed", "cancelled"] as const;

export const MAX_TITLE_LENGTH = 120;
export const MAX_LABEL_LENGTH = 100;
export const MAX_COMMENT_LENGTH = 10_000;

export const DEFAULT_PAGE_LIMIT = 20;
export const MAX_PAGE_LIMIT = 100;
export const MAX_CURSOR_LIMIT = 50;

export const MAX_NOTIFICATION_ATTEMPTS = 3;
