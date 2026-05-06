import express from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import { errorHandler } from "./interfaces/http/middlewares/error-handler.js";
import { ticketsRouter } from "./interfaces/http/routes/tickets.routes.js";
import { projectsRouter } from "./interfaces/http/routes/projects.routes.js";
import { authRouter } from "./interfaces/http/routes/auth.routes.js";
import { usersRouter } from "./interfaces/http/routes/users.routes.js";

const app = express();

// --------------- Global Middlewares ---------------
app.use(helmet());
app.use(
  cors({
    origin: process.env.CORS_ORIGIN || "http://localhost:5173",
    credentials: true,
  }),
);
app.use(express.json());
app.use(cookieParser());

// --------------- Health Check ---------------
app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

// --------------- Routes ---------------
app.use("/api/auth", authRouter);
app.use("/api/users", usersRouter);
app.use("/api/tickets", ticketsRouter);
app.use("/api/projects", projectsRouter);

// --------------- Error Handler (último) ---------------
app.use(errorHandler);

export { app };
