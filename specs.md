# Backend Specification — Mini Jira v0.1

**Fecha:** 2026-04-27  
**Basado en:** `specs.md` (PRD), `backlog.md`, `historias-usuario.md`, `init_db.sql`, `edge-cases-criticos.md`, `frontend-specs.md`  
**Rol:** Arquitecto de Software  
**Estado:** Validado

---

## 1. Stack Tecnológico

| Capa | Tecnología | Versión | Justificación |
|---|---|---|---|
| Runtime | **Node.js** | 20 LTS | Confirmado por Tech Lead |
| Lenguaje | **TypeScript** | ≥ 5.4 | `strict: true` |
| Framework HTTP | **Express** | 5.x | Equipo lo conoce; ecosistema maduro |
| ORM | **Drizzle ORM** | latest stable | Type-safe, SQL-first, migraciones versionadas |
| Base de datos | **PostgreSQL** | 16 | Integridad referencial, enums, índices parciales |
| Caché / sesiones | **Redis** | latest stable | Refresh tokens, rate limiting, cola de emails |
| Validación | **express-validator** | latest stable | Integrado con Express |
| Testing | **Vitest** | latest stable | Rápido, ESM nativo, compatible con frontend |
| Email | **Resend** | latest stable | SMTP corporativo como fallback |

---

## 2. Arquitectura — DDD Táctico Completo

```
src/
  domain/
    auth/
      entities/
      value-objects/
      repositories/
      services/
    tickets/
      entities/
      value-objects/
      aggregates/
      repositories/
      services/
    comments/
      entities/
      value-objects/
      repositories/
      services/
    users/
      entities/
      value-objects/
      repositories/
      services/
    metrics/
      services/
    notifications/
      entities/
      repositories/
      services/
  application/
    use-cases/
      auth/
        login-with-google.use-case.ts
        refresh-token.use-case.ts
        logout.use-case.ts
      tickets/
        create-ticket.use-case.ts
        update-ticket.use-case.ts
        change-ticket-status.use-case.ts
        toggle-blocked.use-case.ts
        archive-ticket.use-case.ts
        assign-user.use-case.ts
        unassign-user.use-case.ts
        replace-labels.use-case.ts
        list-tickets.use-case.ts
        get-ticket.use-case.ts
      comments/
        create-comment.use-case.ts
        archive-comment.use-case.ts
        list-comments.use-case.ts
      users/
        create-user.use-case.ts
        update-user.use-case.ts
        deactivate-user.use-case.ts
        list-users.use-case.ts
        get-user.use-case.ts
      metrics/
        get-by-status.use-case.ts
        get-by-member.use-case.ts
        get-closed-by-month.use-case.ts
        export-csv.use-case.ts
      notifications/
        enqueue-notification.use-case.ts
        process-notification.use-case.ts
        cancel-notification.use-case.ts
  infrastructure/
    db/
      schema/
        users.schema.ts
        tickets.schema.ts
        ticket-assignees.schema.ts
        ticket-labels.schema.ts
        comments.schema.ts
        notifications.schema.ts
      migrations/
      drizzle.config.ts
      connection.ts
    redis/
      redis.client.ts
      token.store.ts
      rate-limiter.ts
    email/
      resend.adapter.ts
      templates/
    repositories/
      drizzle-user.repository.ts
      drizzle-ticket.repository.ts
      drizzle-comment.repository.ts
      drizzle-notification.repository.ts
  interfaces/
    http/
      routes/
        auth.routes.ts
        users.routes.ts
        tickets.routes.ts
        comments.routes.ts
        metrics.routes.ts
      controllers/
        auth.controller.ts
        users.controller.ts
        tickets.controller.ts
        comments.controller.ts
        metrics.controller.ts
      validators/
        auth.validator.ts
        users.validator.ts
        tickets.validator.ts
        comments.validator.ts
        metrics.validator.ts
      middlewares/
        authenticate.ts
        authorize.ts
        rate-limit.ts
        error-handler.ts
        validate.ts
  shared/
    types/
      index.ts
    utils/
      date.ts
      pagination.ts
    constants/
      index.ts
  app.ts
  server.ts
```

### Principios DDD aplicados

- **Entities:** objetos con identidad (`User`, `Ticket`, `Comment`, `Notification`).
- **Value Objects:** objetos inmutables sin identidad (`TicketStatus`, `TicketPriority`, `UserRole`, `Email`).
- **Aggregates:** `Ticket` es el aggregate root — controla las invariantes de assignees, labels y status transitions.
- **Repositories:** interfaces definidas en `domain/`, implementaciones concretas con Drizzle en `infrastructure/repositories/`.
- **Use Cases:** cada operación de negocio es un use case independiente en `application/use-cases/`. Orquesta entidades, repositorios y servicios de dominio.
- **Interfaces HTTP:** controllers delgados que solo traducen HTTP ↔ use cases. Sin lógica de negocio.

---

## 3. Autenticación y Autorización

### 3.1 Flujo OAuth 2.0 (Google Workspace)

1. Frontend redirige a `GET /auth/google`.
2. Express redirige al consent screen de Google.
3. Google redirige a `GET /auth/google/callback` con `code`.
4. Backend intercambia `code` por tokens de Google, obtiene perfil.
5. Si el email existe en tabla `users` → genera JWT (access + refresh).
6. Si el email no existe → responde `403` (cuenta no aprovisionada).
7. Refresh token se almacena en **Redis** con TTL.

### 3.2 Tokens JWT

| Token | Almacenamiento | Expiración | Rotación |
|---|---|---|---|
| Access token | Header `Authorization: Bearer <token>` | 15 min (configurable via `JWT_ACCESS_EXPIRY`) | No |
| Refresh token | httpOnly cookie + Redis | 7 días (configurable via `JWT_REFRESH_EXPIRY`) | Sí — se rota en cada refresh |

**Payload del access token:**

```json
{
  "sub": "uuid-del-usuario",
  "email": "usuario@empresa.com",
  "role": "admin | member",
  "iat": 1234567890,
  "exp": 1234568790
}
```

### 3.3 Mitigación race condition en refresh (Edge Case EC-A)

Cuando múltiples tabs disparan `POST /auth/refresh` simultáneamente:

- Se usa un **lock en Redis** por `userId` durante el refresh.
- El primer request procesa normalmente y rota el refresh token.
- Los requests duplicados detectan el lock, esperan brevemente, y reciben el mismo nuevo access token.
- El refresh token se rota una sola vez.

### 3.4 Matriz de permisos

| Acción | `member` (propio) | `member` (ajeno) | `admin` |
|---|---|---|---|
| Crear ticket | ✅ | — | ✅ |
| Ver ticket | ✅ | ✅ | ✅ |
| Editar ticket | ✅ | ❌ | ✅ |
| Cambiar estado | ✅ | ❌ | ✅ |
| Archivar ticket | ✅ | ❌ | ✅ |
| Ver tickets archivados | ❌ | ❌ | ✅ |
| Borrar comentario propio | ✅ | — | ✅ |
| Borrar comentario ajeno | ❌ | ❌ | ✅ |
| Crear usuario | ❌ | ❌ | ✅ |
| Editar usuario | ✅ (propio) | ❌ | ✅ |
| Desactivar usuario | ❌ | ❌ | ✅ |

---

## 4. Endpoints de la API

### 4.1 Autenticación

| Método | Ruta | Descripción | Auth | Rate Limit |
|---|---|---|---|---|
| `GET` | `/auth/google` | Redirige al consent screen de Google | No | ✅ |
| `GET` | `/auth/google/callback` | Recibe code de Google, emite JWT | No | ✅ |
| `POST` | `/auth/refresh` | Renueva access token con refresh token | No (cookie) | ✅ |
| `POST` | `/auth/logout` | Invalida refresh token en Redis | Sí | ✅ |

### 4.2 Usuarios

| Método | Ruta | Descripción | Auth | Rol |
|---|---|---|---|---|
| `GET` | `/api/users` | Listar usuarios | Sí | Todos |
| `GET` | `/api/users/:id` | Detalle de un usuario | Sí | Todos |
| `POST` | `/api/users` | Crear usuario (aprovisionamiento) | Sí | `admin` |
| `PATCH` | `/api/users/:id` | Editar perfil (nombre, avatar, rol) | Sí | Propio o `admin` |
| `DELETE` | `/api/users/:id` | Desactivar usuario | Sí | `admin` |

### 4.3 Tickets

| Método | Ruta | Descripción | Auth | Rol |
|---|---|---|---|---|
| `GET` | `/api/tickets` | Listar tickets con filtros y paginación offset | Sí | Todos |
| `GET` | `/api/tickets/:id` | Detalle de ticket (incluye assignees, labels) | Sí | Todos |
| `POST` | `/api/tickets` | Crear ticket | Sí | Todos |
| `PATCH` | `/api/tickets/:id` | Editar ticket (título, descripción, prioridad) | Sí | Creador o `admin` |
| `PATCH` | `/api/tickets/:id/status` | Cambiar estado del ticket | Sí | Creador o `admin` |
| `PATCH` | `/api/tickets/:id/blocked` | Toggle flag `is_blocked` | Sí | Creador o `admin` |
| `POST` | `/api/tickets/:id/assignees` | Asignar usuario(s) al ticket | Sí | Creador o `admin` |
| `DELETE` | `/api/tickets/:id/assignees/:userId` | Desasignar un usuario | Sí | Creador o `admin` |
| `PUT` | `/api/tickets/:id/labels` | Reemplazar etiquetas del ticket | Sí | Creador o `admin` |
| `DELETE` | `/api/tickets/:id` | Archivar ticket (soft delete) | Sí | Creador o `admin` |

**Filtros de `GET /api/tickets`:**

| Query param | Tipo | Default |
|---|---|---|
| `status` | `string` (enum) | Todos |
| `priority` | `string` (enum) | Todos |
| `assignee_id` | `uuid` | Todos |
| `label` | `string` | Todos |
| `created_from` | `YYYY-MM-DD` | — |
| `created_to` | `YYYY-MM-DD` | — |
| `page` | `integer` | `1` |
| `limit` | `integer` | `20` (max: 100) |

### 4.4 Comentarios

| Método | Ruta | Descripción | Auth | Rol |
|---|---|---|---|---|
| `GET` | `/api/tickets/:id/comments` | Listar comentarios (cursor-based, excluye archivados) | Sí | Todos |
| `POST` | `/api/tickets/:id/comments` | Crear comentario (dispara notificación) | Sí | Todos |
| `DELETE` | `/api/comments/:commentId` | Archivar comentario (soft delete) | Sí | Autor o `admin` |

**Paginación cursor de comentarios:**

| Query param | Tipo | Default |
|---|---|---|
| `cursor` | `uuid` (id del último comentario) | — |
| `limit` | `integer` | `20` (max: 50) |

### 4.5 Métricas

| Método | Ruta | Descripción | Auth | Rate Limit |
|---|---|---|---|---|
| `GET` | `/api/metrics/by-status` | Tickets por estado (snapshot actual) | Sí | No |
| `GET` | `/api/metrics/by-member` | Tickets por miembro (carga activa) | Sí | No |
| `GET` | `/api/metrics/closed-by-month` | Tickets cerrados por mes (histórico) | Sí | No |
| `GET` | `/api/metrics/export` | Exportar CSV con filtros (stream) | Sí | ✅ |

**Filtros comunes de métricas:**

| Query param | Tipo | Requerido | Default |
|---|---|---|---|
| `from` | `YYYY-MM-DD` | No | Primer día del mes en curso |
| `to` | `YYYY-MM-DD` | No | Hoy |
| `status` | `string[]` | No | Todos |
| `assignee_id` | `uuid` | No | Todos |

### 4.6 Export CSV

**Respuesta exitosa:**

```
HTTP 200
Content-Type: text/csv; charset=utf-8
Content-Disposition: attachment; filename="minijira-metrics-YYYY-MM.csv"
```

**Columnas del CSV (en orden):**

| Columna | Fuente |
|---|---|
| `ticket_id` | `tickets.id` |
| `title` | `tickets.title` |
| `status` | `tickets.status` |
| `priority` | `tickets.priority` |
| `assignees` | Nombres separados por `;` |
| `labels` | Etiquetas separadas por `;` |
| `created_by` | Nombre del creador |
| `created_at` | ISO 8601, UTC |
| `closed_at` | ISO 8601, UTC (vacío si no cerrado) |
| `archived` | `true` / `false` |

- Stream con `res.write()` fila a fila (RFC 4180).
- Campos con comas o saltos de línea se envuelven en comillas dobles.

---

## 5. Formato de Respuestas

### 5.1 Respuesta exitosa

```json
{
  "data": { },
  "meta": {
    "page": 1,
    "limit": 20,
    "total": 85
  }
}
```

Para paginación cursor (comentarios):

```json
{
  "data": [ ],
  "meta": {
    "nextCursor": "uuid-del-último",
    "hasMore": true
  }
}
```

### 5.2 Respuesta de error

```json
{
  "error": {
    "code": "CONFLICT",
    "message": "Ticket was modified by another user",
    "details": { "currentVersion": 6 }
  }
}
```

### 5.3 Códigos HTTP

| Código | Uso |
|---|---|
| `200` | Éxito general |
| `201` | Recurso creado |
| `204` | Eliminación / archivado exitoso |
| `400` | Validación fallida |
| `401` | No autenticado |
| `403` | Sin permisos |
| `404` | Recurso no encontrado |
| `409` | Conflicto de versión (optimistic locking) |
| `429` | Rate limit excedido |
| `500` | Error interno |

---

## 6. Gestión de Concurrencia

### Estrategia: Optimistic Locking con SELECT FOR UPDATE

1. Cada ticket tiene un campo `version` (integer, incrementa en cada UPDATE).
2. Al guardar, el cliente envía el `version` que tenía al abrir el formulario.
3. Dentro de una **transacción**, se ejecuta `SELECT ... FOR UPDATE WHERE id = ?` para adquirir lock a nivel de fila.
4. Se compara el `version` leído con el enviado por el cliente.
5. Si coinciden → se ejecuta el UPDATE con `version = version + 1`.
6. Si no coinciden → se hace rollback y se responde `409 Conflict`.
7. El lock se libera al finalizar la transacción (commit o rollback).

**Ventaja:** elimina la ventana de race condition entre SELECT y UPDATE documentada en Edge Case EC-B.

**Comentarios:** no están sujetos a locking (son append-only); dos comentarios simultáneos se persisten en orden de llegada.

---

## 7. Notificaciones por Email

### 7.1 Eventos que disparan notificación

1. Se asigna un usuario a un ticket.
2. Alguien comenta en un ticket donde eres creador o asignado.
3. Te mencionan con `@handle` en un comentario.

### 7.2 Flujo

1. El use case correspondiente (crear comentario, asignar usuario) inserta un registro en la tabla `notifications` con `status = 'pending'`.
2. Un worker (BullMQ + Redis) consume las notificaciones pendientes.
3. Antes de enviar, el worker verifica:
   - Si el comentario asociado fue archivado (`archived_at IS NOT NULL`) → cancela la notificación (`status = 'cancelled'`).
4. Envía el email vía Resend.
5. Actualiza el status a `'sent'` o `'failed'`.

### 7.3 Resiliencia (Edge Case EC-C)

- La cola de Redis actúa como trigger; la tabla `notifications` es la fuente de verdad.
- Si el worker cae, al reiniciar consulta la tabla por notificaciones `'pending'` y las re-encola.
- Reintentos: máximo 3 intentos con backoff exponencial.
- Tras 3 fallos → `status = 'failed'`.

---

## 8. Rate Limiting

**Alcance:** solo endpoints sensibles.

| Endpoint | Límite | Ventana | Key |
|---|---|---|---|
| `GET /auth/google` | 10 req | 1 min | IP |
| `GET /auth/google/callback` | 10 req | 1 min | IP |
| `POST /auth/refresh` | 20 req | 1 min | userId (cookie) |
| `POST /auth/logout` | 10 req | 1 min | userId |
| `GET /api/metrics/export` | 5 req | 1 min | userId |

Implementado con Redis (`INCR` + `EXPIRE`).

---

## 9. Variables de Entorno

| Variable | Tipo | Requerido | Default | Descripción |
|---|---|---|---|---|
| `DATABASE_URL` | string | Sí | — | Conexión PostgreSQL |
| `REDIS_URL` | string | Sí | — | Conexión Redis |
| `GOOGLE_CLIENT_ID` | string | Sí | — | OAuth 2.0 client ID |
| `GOOGLE_CLIENT_SECRET` | string | Sí | — | OAuth 2.0 client secret |
| `GOOGLE_CALLBACK_URL` | string | Sí | — | Redirect URI del OAuth |
| `JWT_ACCESS_SECRET` | string | Sí | — | Firma de access tokens |
| `JWT_REFRESH_SECRET` | string | Sí | — | Firma de refresh tokens |
| `JWT_ACCESS_EXPIRY` | string | No | `15m` | Expiración access token |
| `JWT_REFRESH_EXPIRY` | string | No | `7d` | Expiración refresh token |
| `RESEND_API_KEY` | string | Sí | — | API key de Resend |
| `EMAIL_FROM` | string | Sí | — | Remitente de emails |
| `PORT` | number | No | `3000` | Puerto del servidor |
| `NODE_ENV` | string | No | `development` | Entorno |
| `CORS_ORIGIN` | string | Sí | — | URL del frontend |

---

## 10. Testing

### Estrategia

- **Framework:** Vitest
- **Nivel:** Unit tests
- **Alcance:** use cases y entities/value objects del dominio

### Convenciones

- Archivos de test junto al archivo fuente: `create-ticket.use-case.test.ts`
- Repositorios se mockean con implementaciones in-memory.
- Naming: `describe('CreateTicketUseCase')` → `it('should create a ticket with valid data')`

---

## 11. Scripts de Desarrollo

| Script | Comando | Descripción |
|---|---|---|
| `dev` | `tsx watch src/server.ts` | Servidor con hot reload |
| `build` | `tsc` | Compilación TypeScript |
| `start` | `node dist/server.js` | Producción |
| `test` | `vitest` | Ejecutar tests |
| `test:coverage` | `vitest --coverage` | Tests con cobertura |
| `db:generate` | `drizzle-kit generate` | Generar migración |
| `db:migrate` | `drizzle-kit migrate` | Aplicar migraciones |
| `db:studio` | `drizzle-kit studio` | UI de Drizzle para DB |
| `lint` | `eslint src/` | Linting |
