import { body, query } from "express-validator";
import {
  TICKET_STATUSES,
  TICKET_PRIORITIES,
  MAX_TITLE_LENGTH,
} from "../../../shared/constants/index.js";

export const listTicketsValidator = [
  query("status")
    .optional()
    .isString()
    .isIn([...TICKET_STATUSES])
    .withMessage(`status must be one of: ${TICKET_STATUSES.join(", ")}`),

  query("priority")
    .optional()
    .isString()
    .isIn([...TICKET_PRIORITIES])
    .withMessage(`priority must be one of: ${TICKET_PRIORITIES.join(", ")}`),

  query("assignee_id")
    .optional()
    .isUUID()
    .withMessage("assignee_id must be a valid UUID"),

  query("label")
    .optional()
    .isString()
    .trim()
    .notEmpty()
    .withMessage("label must not be empty"),

  query("created_from")
    .optional()
    .isISO8601({ strict: true, strictSeparator: true })
    .withMessage("created_from must be a valid date (YYYY-MM-DD)"),

  query("created_to")
    .optional()
    .isISO8601({ strict: true, strictSeparator: true })
    .withMessage("created_to must be a valid date (YYYY-MM-DD)"),

  query("page")
    .optional()
    .isInt({ min: 1 })
    .withMessage("page must be a positive integer"),

  query("limit")
    .optional()
    .isInt({ min: 1, max: 100 })
    .withMessage("limit must be between 1 and 100"),
];

export const createTicketValidator = [
  body("title")
    .exists({ checkFalsy: true })
    .withMessage("title is required")
    .isString()
    .withMessage("title must be a string")
    .trim()
    .isLength({ min: 1, max: MAX_TITLE_LENGTH })
    .withMessage(`title must be between 1 and ${MAX_TITLE_LENGTH} characters`),

  body("description")
    .optional({ nullable: true })
    .isString()
    .withMessage("description must be a string"),

  body("priority")
    .exists({ checkFalsy: true })
    .withMessage("priority is required")
    .isString()
    .isIn([...TICKET_PRIORITIES])
    .withMessage(`priority must be one of: ${TICKET_PRIORITIES.join(", ")}`),
];
