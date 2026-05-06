// ---- User ----
export interface UserDTO {
  id: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  role: "admin" | "member";
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

// ---- Ticket ----
export interface TicketDTO {
  id: string;
  title: string;
  description: string | null;
  status: "todo" | "in_progress" | "review" | "done";
  priority: "low" | "medium" | "high";
  isBlocked: boolean;
  version: number;
  createdBy: string;
  assignees: UserDTO[];
  labels: string[];
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

// ---- Project ----
export interface ProjectDTO {
  id: string;
  name: string;
  description: string | null;
  ownerId: string;
  isArchived: boolean;
  ticketCount: number;
  createdAt: string;
  updatedAt: string;
}

// ---- Comment ----
export interface CommentDTO {
  id: string;
  ticketId: string;
  author: Pick<UserDTO, "id" | "name" | "avatarUrl">;
  body: string;
  createdAt: string;
}

// ---- Notification ----
export interface NotificationDTO {
  id: string;
  type: "ticket_assigned" | "comment_added" | "mention";
  recipientId: string;
  ticketId: string;
  commentId: string | null;
  status: "pending" | "sent" | "failed" | "cancelled";
  attempts: number;
  createdAt: string;
}

// ---- API Response wrappers ----
export interface ApiResponse<T> {
  data: T;
  meta?: PaginationMeta | CursorMeta;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
}

export interface CursorMeta {
  nextCursor: string | null;
  hasMore: boolean;
}

export interface ApiError {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}
