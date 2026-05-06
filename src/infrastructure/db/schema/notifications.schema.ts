import {
  pgTable,
  uuid,
  integer,
  timestamp,
  pgEnum,
  check,
  index,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { users } from "./users.schema.js";
import { tickets } from "./tickets.schema.js";
import { comments } from "./comments.schema.js";

export const notificationStatusEnum = pgEnum("notification_status", [
  "pending",
  "sent",
  "failed",
  "cancelled",
]);

export const notificationTypeEnum = pgEnum("notification_type", [
  "ticket_assigned",
  "comment_added",
  "mention",
]);

export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    type: notificationTypeEnum("type").notNull(),
    recipientId: uuid("recipient_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    ticketId: uuid("ticket_id")
      .notNull()
      .references(() => tickets.id, { onDelete: "cascade" }),
    commentId: uuid("comment_id").references(() => comments.id, {
      onDelete: "set null",
    }),
    status: notificationStatusEnum("status").notNull().default("pending"),
    attempts: integer("attempts").notNull().default(0),
    lastAttemptAt: timestamp("last_attempt_at", { withTimezone: true }),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check("ck_notifications_attempts_max", sql`${table.attempts} <= 3`),
    index("idx_notifications_status")
      .on(table.status)
      .where(sql`${table.status} = 'pending'`),
    index("idx_notifications_recipient_id").on(table.recipientId),
    index("idx_notifications_ticket_id").on(table.ticketId),
    index("idx_notifications_comment_id")
      .on(table.commentId)
      .where(sql`${table.commentId} IS NOT NULL`),
  ],
);
