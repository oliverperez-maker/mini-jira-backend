import "dotenv/config";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";

import * as users from "./schema/users.schema.js";
import * as projects from "./schema/projects.schema.js";
import * as tickets from "./schema/tickets.schema.js";
import * as ticketAssignees from "./schema/ticket-assignees.schema.js";
import * as ticketLabels from "./schema/ticket-labels.schema.js";
import * as comments from "./schema/comments.schema.js";
import * as notifications from "./schema/notifications.schema.js";

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
});

export const db = drizzle(pool, {
  schema: {
    ...users,
    ...projects,
    ...tickets,
    ...ticketAssignees,
    ...ticketLabels,
    ...comments,
    ...notifications,
  },
});

export { pool };
