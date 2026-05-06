# Security Report — Mini Jira (Backend + Frontend API Layer) v0.2

**Fecha:** 2026-05-04  
**Auditor:** Especialista en Seguridad (OWASP)  
**Alcance:** `Base-Spec-Backend/src/` + `mini-jira-frontend/src/api/*` — Express + Drizzle ORM + Redis + PostgreSQL + React SPA  
**Metodología:** OWASP Top 10 (2021)

---

## Resumen Ejecutivo

| Severidad | Hallazgos |
|-----------|-----------|
| CRÍTICO   | 4         |
| ALTO      | 5         |
| MEDIO     | 6         |
| BAJO      | 3         |

---

## CRÍTICO

### C-01 — jwt.verify() sin restricción de algoritmo + secret potencialmente undefined

**Categoría OWASP:** A02:2021 – Cryptographic Failures / A07:2021 – Identification and Authentication Failures  
**Archivo:** [`src/interfaces/http/middlewares/authenticate.ts`](src/interfaces/http/middlewares/authenticate.ts#L33-L36)  
**Evidencia:**

```typescript
const payload = jwt.verify(
  token,
  process.env.JWT_ACCESS_SECRET!,   // ← Non-null assertion sin fallback
) as AuthPayload;
```

**Impacto:**
1. **No se especifica `algorithms`**: permite ataque de confusión de algoritmos (Algorithm Confusion). Un atacante podría forjar tokens con `alg: "none"` en versiones vulnerables o usar la clave pública como HMAC si se migra a RS256.
2. **Si `JWT_ACCESS_SECRET` es `undefined`**: `jwt.verify` recibe `undefined` como secreto, pudiendo aceptar CUALQUIER token (bypass total de autenticación) o lanzar error críptico en runtime.
No existe validación en `server.ts` que garantice la presencia del secreto antes de aceptar conexiones.

---

### C-02 — Ausencia total de implementación de autenticación OAuth

**Categoría OWASP:** A07:2021 – Identification and Authentication Failures  
**Archivo:** [`src/interfaces/http/controllers/auth.controller.ts`](src/interfaces/http/controllers/auth.controller.ts#L1)  
**Evidencia:**

```typescript
// TODO: Implementar controller de autenticación
```

**Impacto:** El sistema no tiene flujo de login implementado. Según el `api-contract.md`, el flujo OAuth es el ÚNICO método de autenticación. Sin él:
- No se pueden emitir access tokens ni refresh tokens.
- No hay forma legítima de autenticar usuarios.
- La aplicación queda inutilizable o se depende de tokens generados externamente sin control.

---

### C-03 — Rutas de auth/users/comments/metrics no montadas en `app.ts`

**Categoría OWASP:** A01:2021 – Broken Access Control  
**Archivo:** [`src/app.ts`](src/app.ts#L28)  
**Evidencia:**

```typescript
// --------------- Routes ---------------
app.use("/api/tickets", ticketsRouter);
// ← Solo tickets está montado. Auth, users, comments, metrics NO están montados.
```

**Impacto:** Los routers de `auth`, `users`, `comments` y `metrics` existen como archivos pero NO se montan en Express. Esto significa:
- No hay rate-limiting en endpoints de auth (cuando se implemente).
- Los controles de acceso definidos en `authorize.ts` no se aplican en ninguna ruta excepto tickets.
- Cualquier implementación futura de esos routers será "dead code" hasta que se monte explícitamente.

---

### C-04 — OAuth callback sin validación de parámetro `state` (Login CSRF)

**Categoría OWASP:** A07:2021 – Identification and Authentication Failures  
**Archivo:** [`mini-jira-frontend/src/api/auth.ts`](../mini-jira-frontend/src/api/auth.ts#L9-L22)  
**Evidencia:**

```typescript
export async function oauthCallback(
  code: string,
): Promise<{ accessToken: string }> {
  const res = await fetch(`${API_BASE_URL}/auth/callback`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code }),   // ← No se envía ni valida 'state'
    credentials: 'include',
  });
```

**Impacto:** No se genera ni valida un parámetro `state` en el flujo OAuth. Un atacante puede ejecutar un **CSRF de login**: engaña a la víctima para completar el flujo OAuth con la cuenta del atacante, asociando la sesión del atacante a la cuenta de la víctima. Esto permite **account takeover** completo.

---

## ALTO

### A-01 — No hay rate-limiting en la ruta de tickets (ni en ninguna ruta montada)

**Categoría OWASP:** A04:2021 – Insecure Design  
**Archivo:** [`src/interfaces/http/routes/tickets.routes.ts`](src/interfaces/http/routes/tickets.routes.ts#L15-L16)  
**Evidencia:**

```typescript
router.get("/", authenticate, listTicketsValidator, validate, listTickets);
router.post("/", authenticate, createTicketValidator, validate, createTicket);
// ← No se usa el middleware rateLimit() en ninguna ruta
```

**Impacto:** A pesar de que existe un middleware `rate-limit.ts` funcional, NO se aplica a ninguna ruta. Un atacante autenticado puede:
- Crear miles de tickets (spam / DoS a la base de datos).
- Exfiltrar datos masivamente vía paginación sin throttle.

---

### A-02 — Falta validación de `description` length en el validator

**Categoría OWASP:** A03:2021 – Injection  
**Archivo:** [`src/interfaces/http/validators/tickets.validator.ts`](src/interfaces/http/validators/tickets.validator.ts#L66-L68)  
**Evidencia:**

```typescript
body("description")
  .optional({ nullable: true })
  .isString()
  .withMessage("description must be a string"),
  // ← No tiene .isLength({ max: 10000 }) como requiere la especificación
```

**Impacto:** Un usuario puede enviar una descripción de tamaño arbitrario (ej. 100 MB) provocando:
- Denial of Service (memory exhaustion en el servidor).
- Posible desbordamiento de almacenamiento en PostgreSQL (campo `text` sin restricción a nivel app).

---

### A-03 — `express.json()` sin límite de body size

**Categoría OWASP:** A05:2021 – Security Misconfiguration  
**Archivo:** [`src/app.ts`](src/app.ts#L18)  
**Evidencia:**

```typescript
app.use(express.json());  // ← Sin { limit: '1mb' } u otra restricción
```

**Impacto:** Express por defecto acepta bodies de hasta 100KB, pero se recomienda configurar explícitamente un límite razonable (ej. `1mb`) para prevenir ataques de payload gigante. Sin esto, combinado con A-02, un cuerpo JSON masivo puede pasar.

---

### A-04 — `CORS_ORIGIN` acepta wildcard implícito por variable de entorno

**Categoría OWASP:** A05:2021 – Security Misconfiguration  
**Archivo:** [`src/app.ts`](src/app.ts#L14)  
**Evidencia:**

```typescript
cors({
  origin: process.env.CORS_ORIGIN || "http://localhost:5173",
  credentials: true,
})
```

**Impacto:** Si `CORS_ORIGIN` se configura como `*` o no se valida que sea un origen específico, combinado con `credentials: true`, el navegador rechazará las cookies (según spec de CORS). Pero si se pone un valor malicioso (ej. el dominio del atacante), se habilita el envío de cookies de refresh token a un origen no confiable. No existe validación del formato/valor de esta variable.

---

### A-05 — Sin protección CSRF para endpoints que usan cookie de sesión

**Categoría OWASP:** A01:2021 – Broken Access Control  
**Archivos:** [`src/app.ts`](src/app.ts#L11-L19), [`mini-jira-frontend/src/api/client.ts`](../mini-jira-frontend/src/api/client.ts#L42-L44)  
**Evidencia:**

```typescript
// Backend: usa cookieParser + credentials: true
app.use(cookieParser());

// Frontend: envía credentials en cada request
credentials: 'include',
```

**Impacto:** La aplicación usa cookies httpOnly para refresh tokens con `credentials: 'include'`. No existe ningún mecanismo CSRF (doble-submit cookie, custom header, ni SameSite enforcement verificado). Un sitio malicioso puede enviar peticiones POST/PATCH/DELETE autenticadas vía la cookie de refresh, ejecutando acciones como refrescar tokens y obtener access tokens del usuario sin su consentimiento.

---

## MEDIO

### M-01 — Carrera de condiciones en rate-limiter (INCR + EXPIRE no atómico)

**Categoría OWASP:** A04:2021 – Insecure Design  
**Archivo:** [`src/infrastructure/redis/rate-limiter.ts`](src/infrastructure/redis/rate-limiter.ts#L15-L19)  
**Evidencia:**

```typescript
const current = await redis.incr(redisKey);
if (current === 1) {
  await redis.expire(redisKey, config.windowSeconds);
}
```

**Impacto:** Si el proceso falla entre `INCR` y `EXPIRE` (o si hay concurrencia alta), la clave puede no expirar nunca, bloqueando al usuario permanentemente. Solución correcta: usar un script Lua o `SET key 1 EX windowSeconds NX` + `INCR`.

---

### M-02 — Información de error expuesta en modo no-producción

**Categoría OWASP:** A05:2021 – Security Misconfiguration  
**Archivo:** [`src/interfaces/http/middlewares/error-handler.ts`](src/interfaces/http/middlewares/error-handler.ts#L17-L20)  
**Evidencia:**

```typescript
message:
  process.env.NODE_ENV === "production"
    ? "Internal server error"
    : err.message,
```

**Impacto:** En entornos no marcados explícitamente como `production` (ej. staging, QA, o un `.env` olvidado), se exponen mensajes de error internos que pueden revelar:
- Estructura de la base de datos.
- Stack traces con rutas del sistema de archivos.
- Nombres de dependencias internas.

---

### M-03 — Falta sanitización de `search`/`archived` query params en tickets

**Categoría OWASP:** A03:2021 – Injection  
**Archivo:** [`src/interfaces/http/validators/tickets.validator.ts`](src/interfaces/http/validators/tickets.validator.ts)  
**Evidencia:**

El validator no incluye validación para los parámetros `search` ni `archived` documentados en `api-contract.md`. Aunque Drizzle ORM usa consultas parametrizadas (mitigando SQL injection directa), la falta de sanitización del input `search` puede resultar en:
- Comportamiento inesperado si se pasa a un LIKE/ILIKE sin escapar wildcards (`%`, `_`).
- Potencial bypass de filtros si `archived` no se valida como booleano.

---

### M-04 — Cookie de refresh token sin configuración explícita de seguridad

**Categoría OWASP:** A07:2021 – Identification and Authentication Failures  
**Archivo:** [`src/infrastructure/redis/token.store.ts`](src/infrastructure/redis/token.store.ts)  
**Evidencia:**

El `token.store.ts` maneja hash y verificación del refresh token, pero NO existe código en ningún controller que setee la cookie con atributos de seguridad:
```
httpOnly: true, secure: true, sameSite: 'strict', path: '/auth'
```

Sin `secure: true`, la cookie se envía en HTTP plano. Sin `sameSite`, se es vulnerable a CSRF. Sin `path: '/auth'`, la cookie se envía en TODAS las requests.

---

### M-05 — No se valida que `assigneeIds` y `labels` en creación de ticket sean arrays sanitizados

**Categoría OWASP:** A03:2021 – Injection  
**Archivo:** [`src/interfaces/http/validators/tickets.validator.ts`](src/interfaces/http/validators/tickets.validator.ts#L54-L72)  
**Evidencia:**

El `createTicketValidator` no valida `assigneeIds` ni `labels` (campos documentados en el contrato). El controller directamente usa `req.body` sin validación de estos campos. Si se implementa su procesamiento, arrays con valores no-UUID en `assigneeIds` llegarán a la base de datos.

---

### M-06 — Descarga CSV con fallback sin autenticación

**Categoría OWASP:** A01:2021 – Broken Access Control  
**Archivo:** [`mini-jira-frontend/src/api/metrics.ts`](../mini-jira-frontend/src/api/metrics.ts#L55-L60)  
**Evidencia:**

```typescript
if (accessToken) {
  // Fetch con Authorization header...
  return;
}

// Fallback: descarga sin header de autenticación
document.body.appendChild(a);
a.click();  // ← se ejecuta sin Authorization header
document.body.removeChild(a);
```

**Impacto:** Si `accessToken` es `null` (store limpiado o condición de carrera), el código ejecuta la descarga vía tag `<a>` sin header de autenticación. Si el servidor valida solo Bearer token (no cookie) para el endpoint de export, el recurso podría ser inaccesible (fallo silencioso) o, si se relaja la validación del servidor, accesible sin autenticación.

---

## BAJO

### B-01 — Logging insuficiente: solo `console.error` sin context

**Categoría OWASP:** A09:2021 – Security Logging and Monitoring Failures  
**Archivo:** [`src/interfaces/http/middlewares/error-handler.ts`](src/interfaces/http/middlewares/error-handler.ts#L9)  
**Evidencia:**

```typescript
console.error("[error]", err.message);
```

**Impacto:** No se logea:
- IP del cliente, path, método HTTP, userId.
- No hay logging de eventos de seguridad (login fallidos, accesos denegados, rate-limit hits).
- No hay integración con un sistema de logging estructurado (pino, winston).
- Imposibilita detección y respuesta a incidentes.

---

### B-02 — `Resend` API key sin validación al arranque

**Categoría OWASP:** A05:2021 – Security Misconfiguration  
**Archivo:** [`src/infrastructure/email/resend.adapter.ts`](src/infrastructure/email/resend.adapter.ts#L3)  
**Evidencia:**

```typescript
export const resend = new Resend(process.env.RESEND_API_KEY);
```

**Impacto:** Si `RESEND_API_KEY` es `undefined`, el adaptador se inicializa con un SDK roto. Las notificaciones fallarán silenciosamente en runtime en lugar de fallar ruidosamente al arranque.

---

### B-03 — `DATABASE_URL` y `REDIS_URL` no validados antes de uso

**Categoría OWASP:** A05:2021 – Security Misconfiguration  
**Archivo:** [`src/infrastructure/db/connection.ts`](src/infrastructure/db/connection.ts#L13) y [`src/infrastructure/redis/redis.client.ts`](src/infrastructure/redis/redis.client.ts#L3)  
**Evidencia:**

```typescript
// connection.ts
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });

// redis.client.ts
export const redis = new IORedis.default(process.env.REDIS_URL ?? "redis://localhost:6379");
```

**Impacto:** 
- `DATABASE_URL` puede ser `undefined`, causando un error tardío al primer query.
- `REDIS_URL` tiene fallback a localhost, lo cual puede conectar al Redis incorrecto en producción (o a ninguno, si no hay Redis local).
- Ambos deberían validarse al arranque con un fail-fast.

---

## Resumen de Riesgos No Implementados (por diseño pendiente)

Los siguientes módulos están marcados como `// TODO` y representan **deuda de seguridad**:
- `auth.controller.ts` — Sin flujo OAuth (no hay autenticación).
- `auth.validator.ts` — Sin validación de inputs de auth.
- `users.controller.ts` — Sin control de acceso a gestión de usuarios.
- `comments.controller.ts` — Sin validación ni autorización de comentarios.
- `metrics.controller.ts` — Sin protección de endpoints de métricas.

---

## Metodología

Se auditaron todos los archivos bajo `src/` con foco en:
1. **Código implementado** — Vulnerabilidades activas en código funcional.
2. **Configuraciones** — Variables de entorno, middleware, CORS.
3. **Diseño** — Patrones que facilitan futuras vulnerabilidades.
4. **Ausencias críticas** — Funcionalidad de seguridad requerida pero no implementada.

Se utilizó como referencia el `api-contract.md` para validar que los controles de seguridad documentados estén efectivamente implementados.
