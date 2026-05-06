import type { Request, Response, NextFunction, ErrorRequestHandler } from "express";

export const errorHandler: ErrorRequestHandler = (
  err: Error,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void => {
  console.error("[error]", err.message);

  const status = (err as any).status ?? 500;
  const code = (err as any).code ?? "INTERNAL_ERROR";

  res.status(status).json({
    error: {
      code,
      message:
        process.env.NODE_ENV === "production"
          ? "Internal server error"
          : err.message,
    },
  });
};
