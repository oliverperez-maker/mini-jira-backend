# Correction Prompt — Remediación de Seguridad OWASP v0.2

> **Instrucción para el agente corrector:** Aplica las siguientes correcciones en el orden indicado (de mayor a menor severidad). Cada sección incluye el archivo, el problema y la corrección exacta a implementar. No alteres la lógica de negocio existente.

---

## Fase 1 — CRÍTICO (aplicar primero)

### 1.1 Validar variables de entorno críticas al arranque

**Archivo:** `src/server.ts`  
**Acción:** Antes de `bootstrap()`, agregar validación fail-fast de todas las env vars obligatorias:

```typescript
const REQUIRED_ENV = [
  'JWT_ACCESS_SECRET',
  'JWT_REFRESH_SECRET',
  'DATABASE_URL',
  'REDIS_URL',
  'RESEND_API_KEY',
  'CORS_ORIGIN',
] as const;

function validateEnv(): void {
  const missing = REQUIRED_ENV.filter((key) => !process.env[key]);
  if (missing.length > 0) {
    console.error(`[server] Missing required env vars: ${missing.join(', ')}`);
    process.exit(1);
  }
}

validateEnv();
```

---

### 1.2 Montar TODOS los routers en `app.ts`

**Archivo:** `src/app.ts`  
**Acción:** Importar y montar los routers faltantes:

```typescript
import { authRouter } from "./interfaces/http/routes/auth.routes.js";
import { usersRouter } from "./interfaces/http/routes/users.routes.js";
import { commentsRouter } from "./interfaces/http/routes/comments.routes.js";
import { metricsRouter } from "./interfaces/http/routes/metrics.routes.js";

// En la sección de Routes:
app.use("/auth", authRouter);
app.use("/api/users", usersRouter);
app.use("/api/tickets", ticketsRouter);
app.use("/api/metrics", metricsRouter);
// Comments se monta como sub-ruta de tickets:
app.use("/api/tickets/:ticketId/comments", commentsRouter);
app.use("/api/comments", commentsRouter); // Para DELETE /api/comments/:commentId
```

---

### 1.3 Restringir algoritmo en jwt.verify()

**Archivo:** `src/interfaces/http/middlewares/authenticate.ts`  
**Acción:** Agregar el parámetro `algorithms` a la llamada de `jwt.verify`:

```typescript
const payload = jwt.verify(
  token,
  process.env.JWT_ACCESS_SECRET!,
  { algorithms: ['HS256'] },
) as AuthPayload;
```

---

### 1.4 Implementar parámetro `state` en flujo OAuth

**Archivo (Frontend):** `mini-jira-frontend/src/api/auth.ts`  
**Acción:**
1. En `getOAuthUrl()`, guardar en `sessionStorage` un valor `state` criptográficamente aleatorio:
```typescript
export async function getOAuthUrl(): Promise<{ url: string }> {
  const state = crypto.randomUUID();
  sessionStorage.setItem('oauth_state', state);
  const res = await fetch(`${API_BASE_URL}/auth/oauth-url?state=${encodeURIComponent(state)}`);
  if (!res.ok) throw new Error('Failed to get OAuth URL');
  return res.json();
}
```

2. En `oauthCallback()`, enviar y validar el `state`:
```typescript
export async function oauthCallback(
  code: string,
  state: string,
): Promise<{ accessToken: string }> {
  const savedState = sessionStorage.getItem('oauth_state');
  if (!savedState || savedState !== state) {
    throw new Error('OAuth state mismatch — possible CSRF');
  }
  sessionStorage.removeItem('oauth_state');
  const res = await fetch(`${API_BASE_URL}/auth/callback`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code, state }),
    credentials: 'include',
  });
  // ...
}
```

**Archivo (Backend):** El auth controller debe generar, almacenar (en Redis con TTL 5min) y validar el `state` antes de emitir tokens.

---

### 1.5 Implementar el controller de autenticación (esqueleto seguro)

**Archivo:** `src/interfaces/http/controllers/auth.controller.ts`  
**Acción:** Implementar los 4 endpoints de auth según el api-contract.md:
- `GET /auth/oauth-url` → devuelve `{ url }` con la URL de Google OAuth
- `POST /auth/callback` → recibe `{ code }`, intercambia con Google, emite tokens
- `POST /auth/refresh` → valida cookie httpOnly, rota tokens con lock Redis
- `POST /auth/logout` → invalida refresh token en Redis, limpia cookie

**Requisitos de seguridad:**
- El refresh token cookie debe setearse con: `httpOnly: true, secure: true, sameSite: 'strict', path: '/auth', maxAge: 7 * 24 * 60 * 60 * 1000`
- El access token debe tener TTL corto (15 min).
- Usar `tokenStore.acquireRefreshLock()` en refresh para evitar race conditions.
- Validar que el email retornado por Google exista como usuario activo en la DB.

---

## Fase 2 — ALTO

### 2.1 Aplicar rate-limiting a las rutas de tickets

**Archivo:** `src/interfaces/http/routes/tickets.routes.ts`  
**Acción:** Importar y aplicar el middleware `rateLimit`:

```typescript
import { rateLimit } from "../middlewares/rate-limit.js";

const ticketRateLimit = rateLimit({
  maxRequests: 60,
  windowSeconds: 60,
  keyFn: (req) => `tickets:${req.user?.sub ?? req.ip}`,
});

router.get("/", authenticate, ticketRateLimit, listTicketsValidator, validate, listTickets);
router.post("/", authenticate, ticketRateLimit, createTicketValidator, validate, createTicket);
```

---

### 2.2 Agregar validación de longitud a `description`

**Archivo:** `src/interfaces/http/validators/tickets.validator.ts`  
**Acción:** Modificar el validador de `description` en `createTicketValidator`:

```typescript
body("description")
  .optional({ nullable: true })
  .isString()
  .withMessage("description must be a string")
  .isLength({ max: 10000 })
  .withMessage("description must be at most 10,000 characters"),
```

---

### 2.3 Configurar límite explícito en `express.json()`

**Archivo:** `src/app.ts`  
**Acción:** Agregar `limit`:

```typescript
app.use(express.json({ limit: '1mb' }));
```

---

### 2.4 Validar formato de `CORS_ORIGIN`

**Archivo:** `src/server.ts` (en la función `validateEnv`)  
**Acción:** Añadir validación de que `CORS_ORIGIN` es una URL válida y no es `*`:

```typescript
if (process.env.CORS_ORIGIN === '*') {
  console.error('[server] CORS_ORIGIN cannot be "*" when credentials are enabled');
  process.exit(1);
}
try {
  new URL(process.env.CORS_ORIGIN!);
} catch {
  console.error('[server] CORS_ORIGIN must be a valid URL');
  process.exit(1);
}
```

---

### 2.5 Implementar protección CSRF

**Archivo:** `src/app.ts` y middleware nuevo  
**Acción:** Agregar verificación de header custom para peticiones state-changing. El frontend ya envía `Content-Type: application/json` que no es posible desde formularios HTML puros, pero se debe reforzar con verificación de `Origin`/`Referer`:

```typescript
// src/interfaces/http/middlewares/csrf-check.ts
import type { Request, Response, NextFunction } from "express";

export function csrfCheck(req: Request, res: Response, next: NextFunction): void {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  
  const origin = req.headers.origin;
  const allowedOrigin = process.env.CORS_ORIGIN;
  
  if (!origin || origin !== allowedOrigin) {
    res.status(403).json({ error: { code: 'CSRF_REJECTED', message: 'Origin mismatch' } });
    return;
  }
  next();
}
```

Montar en `app.ts` después de CORS: `app.use(csrfCheck);`

---

## Fase 3 — MEDIO

### 3.1 Hacer atómico el rate-limiter con script Lua

**Archivo:** `src/infrastructure/redis/rate-limiter.ts`  
**Acción:** Reemplazar el INCR + EXPIRE por un script Lua atómico:

```typescript
const RATE_LIMIT_SCRIPT = `
  local current = redis.call('INCR', KEYS[1])
  if current == 1 then
    redis.call('EXPIRE', KEYS[1], ARGV[1])
  end
  return current
`;

export const rateLimiter = {
  async isRateLimited(
    key: string,
    config: RateLimitConfig,
  ): Promise<{ limited: boolean; remaining: number }> {
    const redisKey = `rate_limit:${key}`;
    const current = await redis.eval(
      RATE_LIMIT_SCRIPT, 1, redisKey, config.windowSeconds
    ) as number;

    const remaining = Math.max(0, config.maxRequests - current);
    return { limited: current > config.maxRequests, remaining };
  },
};
```

---

### 3.2 Nunca exponer `err.message` ni en desarrollo sin autenticación

**Archivo:** `src/interfaces/http/middlewares/error-handler.ts`  
**Acción:** Siempre devolver mensaje genérico en la respuesta HTTP. Logear el detalle internamente:

```typescript
export const errorHandler: ErrorRequestHandler = (err, _req, res, _next): void => {
  console.error("[error]", { message: err.message, stack: err.stack });

  const status = (err as any).status ?? 500;
  const code = (err as any).code ?? "INTERNAL_ERROR";

  res.status(status).json({
    error: {
      code,
      message: status >= 500 ? "Internal server error" : err.message,
    },
  });
};
```

---

### 3.3 Agregar validación de `search` y `archived` en tickets validator

**Archivo:** `src/interfaces/http/validators/tickets.validator.ts`  
**Acción:** Agregar al `listTicketsValidator`:

```typescript
query("search")
  .optional()
  .isString()
  .trim()
  .isLength({ min: 1, max: 200 })
  .withMessage("search must be between 1 and 200 characters"),

query("archived")
  .optional()
  .isBoolean({ strict: false })
  .withMessage("archived must be true or false"),
```

---

### 3.4 Agregar validación de `assigneeIds` y `labels` en createTicketValidator

**Archivo:** `src/interfaces/http/validators/tickets.validator.ts`  
**Acción:** Añadir al array `createTicketValidator`:

```typescript
body("assigneeIds")
  .optional()
  .isArray()
  .withMessage("assigneeIds must be an array"),

body("assigneeIds.*")
  .isUUID()
  .withMessage("each assigneeId must be a valid UUID"),

body("labels")
  .optional()
  .isArray()
  .withMessage("labels must be an array"),

body("labels.*")
  .isString()
  .trim()
  .isLength({ min: 1, max: 100 })
  .withMessage("each label must be between 1 and 100 characters"),
```

---

### 3.5 Corregir descarga CSV sin auth en fallback

**Archivo:** `mini-jira-frontend/src/api/metrics.ts`  
**Acción:** Eliminar la rama fallback que hace click sin autenticación. Si no hay token, redirigir a login:

```typescript
export function downloadCSV(filters: DashboardFilters = {}): void {
  const { accessToken } = useAuthStore.getState();
  const url = buildExportCSVUrl(filters);

  if (!accessToken) {
    window.location.href = '/login';
    return;
  }

  fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
    credentials: 'include',
  })
    .then((res) => {
      if (!res.ok) throw new Error('Export failed');
      return res.blob();
    })
    .then((blob) => {
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = 'metrics-export.csv';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(blobUrl);
    });
}
```

---

## Fase 4 — BAJO

### 4.1 Implementar logging estructurado

**Acción:** Instalar `pino` y reemplazar `console.error`/`console.log` en todo el proyecto:

```bash
npm install pino pino-pretty
```

Crear `src/shared/utils/logger.ts`:

```typescript
import pino from "pino";

export const logger = pino({
  level: process.env.LOG_LEVEL || "info",
  transport: process.env.NODE_ENV !== "production"
    ? { target: "pino-pretty" }
    : undefined,
});
```

Usar `logger.error({ err, req: { method, path, ip, userId } })` en el error handler.

---

### 4.2 Validar `RESEND_API_KEY` al arranque

**Acción:** Ya cubierto en la corrección 1.1 (se añadió a `REQUIRED_ENV`).

---

### 4.3 Eliminar fallback de `REDIS_URL` a localhost

**Archivo:** `src/infrastructure/redis/redis.client.ts`  
**Acción:** Quitar el fallback y depender de la validación de env:

```typescript
export const redis = new IORedis.default(process.env.REDIS_URL!);
```

Agregar `'REDIS_URL'` al array `REQUIRED_ENV` en `server.ts`.

---

## Checklist de Verificación Post-Corrección

- [ ] Todas las env vars requeridas documentadas en `.env.example`
- [ ] `npm run build` compila sin errores
- [ ] Tests de autenticación pasan (mock de Google OAuth)
- [ ] Rate-limiting funcional verificado con tests de integración
- [ ] Cookie de refresh token inspeccionada en DevTools (flags correctos)
- [ ] Error handler no expone detalles en modo producción
- [ ] Logging captura IP, userId, method, path en eventos de seguridad
