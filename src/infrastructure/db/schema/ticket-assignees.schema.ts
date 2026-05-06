import { pgTable, uuid, primaryKey, index } from "drizzle-orm/pg-core";
import { tickets } from "./tickets.schema.js";
import { users } from "./users.schema.js";

export const ticketAssignees = pgTable(
  "ticket_assignees",
  {
    ticketId: uuid("ticket_id")
      .notNull()
      .references(() => tickets.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
  },
  (table) => [
    primaryKey({ columns: [table.ticketId, table.userId] }),
    index("idx_ta_user_id").on(table.userId),
  ],
);
