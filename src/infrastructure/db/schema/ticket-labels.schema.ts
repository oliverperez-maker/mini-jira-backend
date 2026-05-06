import { pgTable, uuid, varchar, primaryKey, check } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { tickets } from "./tickets.schema.js";

export const ticketLabels = pgTable(
  "ticket_labels",
  {
    ticketId: uuid("ticket_id")
      .notNull()
      .references(() => tickets.id, { onDelete: "cascade" }),
    label: varchar("label", { length: 100 }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.ticketId, table.label] }),
    check("ck_ticket_labels_label_not_blank", sql`TRIM(${table.label}) <> ''`),
  ],
);
