import { Router } from "express";
import { authenticate } from "../middlewares/authenticate.js";
import { validate } from "../middlewares/validate.js";
import {
  listTicketsValidator,
  createTicketValidator,
} from "../validators/tickets.validator.js";
import {
  listTickets,
  createTicket,
} from "../controllers/tickets.controller.js";

const router = Router();

router.get("/", authenticate, listTicketsValidator, validate, listTickets);
router.post("/", authenticate, createTicketValidator, validate, createTicket);

export { router as ticketsRouter };
