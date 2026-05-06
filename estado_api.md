# Estado del API — Mini Jira Backend

> Última actualización: 2026-04-27

---

## Resumen Ejecutivo

El proyecto es un **esqueleto arquitectónico DDD** sobre Express 5 + Drizzle ORM + PostgreSQL 16. Aproximadamente el **37 % de los archivos (33/89) tienen implementación real**; el 63 % restante son stubs con `// TODO`.

---

## Hitos Completados

### 1. Infraestructura Base

| Componente | Archivo(s) | Estado |
|---|---|---|
| Express app (helmet, cors, cookie-parser, health-check) | `src/app.ts` | Implementado |
| Bootstrap del servidor (verifica PG + Redis) | `src/server.ts` | Implementado |
| Conexión PostgreSQL + Drizzle | `src/infrastructure/db/connection.ts` | Implementado |
| Cliente Redis (IORedis) | `src/infrastructure/redis/redis.client.ts` | Implementado |
| Almacén de refresh tokens en Redis (hash + bcrypt + lock NX) | `src/infrastructure/redis/token.store.ts` | Implementado |
| Rate limiter con sliding window en Redis | `src/infrastructure/redis/rate-limiter.ts` | Implementado |
| Adapter de email con Resend SDK | `src/infrastructure/email/resend.adapter.ts` | Implementado |

### 2. Esquemas de Base de Datos (Drizzle ORM)

Los 6 schemas están **completos** con enums nativos PG, constraints CHECK, foreign keys e índices parciales:

| Schema | Índices |
|---|---|
| `users.schema.ts` | `idx_users_email` (unique), `idx_users_is_active` (partial) |
| `tickets.schema.ts` | `idx_tickets_created_by`, `idx_tickets_status` (partial), `idx_tickets_priority` (partial), `idx_tickets_created_at`, `idx_tickets_archived_at` (partial) |
| `ticket-assignees.schema.ts` | `idx_ta_user_id` |
| `ticket-labels.schema.ts` | — (PK compuesta suficiente) |
| `comments.schema.ts` | `idx_comments_ticket_id`, `idx_comments_author_id`, `idx_comments_created_at`, `idx_comments_archived_at` (partial) |
| `notifications.schema.ts` | `idx_notifications_status` (partial), `idx_notifications_recipient_id`, `idx_notifications_ticket_id`, `idx_notifications_comment_id` (partial) |

### 3. Capa de Dominio — Entidades y Value Objects

| Artefacto | Lógica destacada |
|---|---|
| `User` entity | Propiedades tipadas |
| `Email` VO | Validación regex + normalización |
| `UserRole` VO | Factory `create()`, `isAdmin()` |
| `Ticket` entity | `isArchived()` |
| `TicketStatus` VO | **Máquina de estados** con transiciones válidas |
| `TicketPriority` VO | Factory validada |
| `TicketAggregate` | `changeStatus()`, `toggleBlocked()`, `archive()` con invariantes |
| `Comment` entity | `isArchived()` |
| `CommentBody` VO | Max 10K chars, `extractMentions()` |
| `Notification` entity | `canRetry()`, `markSent()`, `markFailed()`, `cancel()` |

### 4. Middlewares HTTP

| Middleware | Descripción |
|---|---|
| `authenticate.ts` | Verificación JWT (`jsonwebtoken`), augmenta `req.user` |
| `authorize.ts` | Autorización por rol (admin/member) |
| `rate-limit.ts` | Wrapper del rate limiter con header `X-RateLimit-Remaining` |
| `error-handler.ts` | Error handler global, oculta stack en producción |
| `validate.ts` | Validación con `express-validator` |

### 5. Shared (Tipos, Constantes, Utilidades)

- **DTOs completos:** `UserDTO`, `TicketDTO`, `CommentDTO`, `NotificationDTO`, `ApiResponse<T>`, `PaginationMeta`, `CursorMeta`, `ApiError`
- **Constantes de negocio:** longitudes máximas, límites de paginación
- **Utils:** helpers de fecha, parsers de paginación offset/cursor

---

## Pendiente (63 % del proyecto)

### Prioridad Alta — Camino Crítico al MVP

| # | Tarea | Archivos | Cantidad |
|---|---|---|---|
| 1 | Definir métodos en interfaces de repositorio | `domain/*/repositories/*.ts` | 4 |
| 2 | Implementar repositorios Drizzle | `infrastructure/repositories/drizzle-*.ts` | 4 |
| 3 | Implementar use cases | `application/use-cases/**/*.ts` | 28 |
| 4 | Implementar controllers HTTP | `interfaces/http/controllers/*.ts` | 5 |
| 5 | Implementar validators HTTP | `interfaces/http/validators/*.ts` | 5 |
| 6 | Registrar rutas y conectar en `app.ts` | `interfaces/http/routes/*.ts` + `app.ts` | 6 |
| 7 | Implementar domain services | `domain/*/services/*.ts` | 6 |

### Prioridad Media

| # | Tarea | Notas |
|---|---|---|
| 8 | Inyección de dependencias | No hay container DI; decidir patrón (manual, tsyringe, etc.) |
| 9 | Generar migraciones Drizzle | `npm run db:generate` → push manual |
| 10 | Crear archivo `.env` | Variables: `DATABASE_URL`, `REDIS_URL`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `RESEND_API_KEY`, `EMAIL_FROM`, `CORS_ORIGIN` |

### Prioridad Baja

| # | Tarea |
|---|---|
| 11 | Tests unitarios e integración (Vitest configurado, 0 tests escritos) |
| 12 | CI/CD pipeline |
| 13 | Documentación OpenAPI / Swagger |

---

## Decisiones Arquitectónicas Vigentes

1. **DDD Táctico** — Entities, Value Objects, Aggregates, Repository pattern
2. **Express 5 + ESM** — `"type": "module"` con extensiones `.js`
3. **Drizzle ORM** — Schemas type-safe, enums PG nativos
4. **Optimistic Locking** — Campo `version` en tickets
5. **Soft deletes** — `archivedAt` (no DELETE real)
6. **JWT + Redis** — Access token en header, refresh token hasheado con lock NX
7. **Rate limiting Redis** — Sliding window counter
8. **Paginación dual** — Offset (tickets/users), Cursor (comments)
9. **Resend** — Cola de notificaciones: pending → sent/failed/cancelled (max 3 reintentos)
10. **Path aliases** — `@domain/*`, `@application/*`, etc.

---

## Métricas

| Métrica | Valor |
|---|---|
| Archivos totales | 89 |
| Implementados | 33 (37 %) |
| Stubs / TODO | 57 (63 %) |
| Tests escritos | 0 |
| Migraciones generadas | 0 |
