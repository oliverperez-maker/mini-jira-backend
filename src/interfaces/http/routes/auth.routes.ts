import { Router } from "express";
import jwt from "jsonwebtoken";
import { db } from "../../../infrastructure/db/connection.js";
import { users } from "../../../infrastructure/db/schema/users.schema.js";
import { eq } from "drizzle-orm";

const router = Router();

// GET /auth/oauth-url — En desarrollo, redirige a una página de selección de usuario
router.get("/oauth-url", (_req, res) => {
  // En dev, el "OAuth URL" apunta al callback local con un code ficticio
  const callbackUrl = `${process.env.CORS_ORIGIN || "http://localhost:5173"}/login/callback?code=dev-login`;
  res.json({ url: callbackUrl });
});

// POST /auth/callback — Intercambia code por accessToken
router.post("/callback", async (req, res) => {
  const { code } = req.body;

  if (!code) {
    res.status(400).json({
      error: { code: "VALIDATION_ERROR", message: "Code is required" },
    });
    return;
  }

  // En desarrollo: el code "dev-login" autentica como el primer admin
  // Formato alternativo: "dev-login:<email>" para elegir usuario
  let email = "laura.garcia@empresa.com"; // default: admin user from seed

  if (code.startsWith("dev-login:")) {
    email = code.split(":")[1];
  }

  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.email, email))
    .limit(1);

  if (!user) {
    res.status(403).json({
      error: {
        code: "ACCOUNT_NOT_PROVISIONED",
        message: "Email not found in system",
      },
    });
    return;
  }

  const accessToken = jwt.sign(
    { sub: user.id, email: user.email, role: user.role },
    process.env.JWT_ACCESS_SECRET!,
    { expiresIn: process.env.JWT_ACCESS_EXPIRY || "15m" },
  );

  const refreshToken = jwt.sign(
    { sub: user.id },
    process.env.JWT_REFRESH_SECRET!,
    { expiresIn: process.env.JWT_REFRESH_EXPIRY || "7d" },
  );

  res.cookie("refreshToken", refreshToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 7 * 24 * 60 * 60 * 1000, // 7 días
  });

  res.json({ accessToken });
});

// POST /auth/refresh — Renueva el access token usando la cookie
router.post("/refresh", async (req, res) => {
  const token = req.cookies?.refreshToken;

  if (!token) {
    res.status(401).json({
      error: { code: "UNAUTHORIZED", message: "Refresh token missing" },
    });
    return;
  }

  try {
    const payload = jwt.verify(token, process.env.JWT_REFRESH_SECRET!) as {
      sub: string;
    };

    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.id, payload.sub))
      .limit(1);

    if (!user) {
      res.status(401).json({
        error: { code: "UNAUTHORIZED", message: "User not found" },
      });
      return;
    }

    const accessToken = jwt.sign(
      { sub: user.id, email: user.email, role: user.role },
      process.env.JWT_ACCESS_SECRET!,
      { expiresIn: process.env.JWT_ACCESS_EXPIRY || "15m" },
    );

    res.json({ accessToken });
  } catch {
    res.status(401).json({
      error: { code: "UNAUTHORIZED", message: "Invalid refresh token" },
    });
  }
});

// POST /auth/logout
router.post("/logout", (_req, res) => {
  res.clearCookie("refreshToken");
  res.status(204).send();
});

export { router as authRouter };
