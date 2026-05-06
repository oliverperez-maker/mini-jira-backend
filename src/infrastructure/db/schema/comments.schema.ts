import {
  pgTable,
  uuid,
  text,
  timestamp,
  check,
  index,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { tickets } from "./tickets.schema.js";
import { users } from "./users.schema.js";

export const comments = pgTable(
  "comments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ticketId: uuid("ticket_id")
      .notNull()
      .references(() => tickets.id, { onDelete: "cascade" }),
    authorId: uuid("author_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    body: text("body").notNull(),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check("ck_comments_body_not_blank", sql`TRIM(${table.body}) <> ''`),
    index("idx_comments_ticket_id").on(table.ticketId),
    index("idx_comments_author_id").on(table.authorId),
    index("idx_comments_created_at").on(table.createdAt),
    index("idx_comments_archived_at")
      .on(table.archivedAt)
      .where(sql`${table.archivedAt} IS NOT NULL`),
  ],
);
