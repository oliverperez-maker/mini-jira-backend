import {
  pgTable,
  uuid,
  varchar,
  text,
  boolean,
  integer,
  timestamp,
  pgEnum,
  check,
  index,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { users } from "./users.schema.js";
import { projects } from "./projects.schema.js";

export const ticketStatusEnum = pgEnum("ticket_status", [
  "todo",
  "in_progress",
  "review",
  "done",
]);

export const ticketPriorityEnum = pgEnum("ticket_priority", [
  "low",
  "medium",
  "high",
]);

export const tickets = pgTable(
  "tickets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    title: varchar("title", { length: 120 }).notNull(),
    description: text("description"),
    status: ticketStatusEnum("status").notNull().default("todo"),
    priority: ticketPriorityEnum("priority").notNull(),
    isBlocked: boolean("is_blocked").notNull().default(false),
    version: integer("version").notNull().default(1),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    projectId: uuid("project_id")
      .references(() => projects.id, { onDelete: "set null" }),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    check("ck_tickets_title_not_blank", sql`TRIM(${table.title}) <> ''`),
    check("ck_tickets_version_positive", sql`${table.version} >= 1`),
    index("idx_tickets_created_by").on(table.createdBy),
    index("idx_tickets_status")
      .on(table.status)
      .where(sql`${table.archivedAt} IS NULL`),
    index("idx_tickets_priority")
      .on(table.priority)
      .where(sql`${table.archivedAt} IS NULL`),
    index("idx_tickets_created_at").on(table.createdAt),
    index("idx_tickets_archived_at")
      .on(table.archivedAt)
      .where(sql`${table.archivedAt} IS NOT NULL`),
  ],
);
