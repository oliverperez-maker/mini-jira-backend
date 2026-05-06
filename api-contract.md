# API Contract — Mini Jira v0.1

**Fecha:** 2026-04-27  
**Propósito:** Documento de handoff Backend → Frontend  
**Base URL:** `http://localhost:3000` (configurable via `PORT`)  
**Prefijo API:** `/api` (excepto auth)  
**Content-Type:** `application/json` (excepto CSV export)

---

## Tabla de Contenidos

1. [Convenciones Generales](#1-convenciones-generales)
2. [Autenticación](#2-autenticación)
3. [Usuarios](#3-usuarios)
4. [Tickets](#4-tickets)
5. [Comentarios](#5-comentarios)
6. [Métricas](#6-métricas)
7. [Modelos de Datos (DTOs)](#7-modelos-de-datos-dtos)
8. [Códigos de Error](#8-códigos-de-error)
9. [Discrepancias Backend ↔ Frontend](#9-discrepancias-backend--frontend)

---

## 1. Convenciones Generales

### 1.1 Formato de respuesta exitosa

```jsonc
{
  "data": { /* recurso o array de recursos */ },
  "meta": { /* paginación, opcional */ }
}
```

### 1.2 Paginación Offset (Tickets, Usuarios)

```json
{
  "data": [],
  "meta": {
    "page": 1,
    "limit": 20,
    "total": 85
  }
}
```

### 1.3 Paginación Cursor (Comentarios)

```json
{
  "data": [],
  "meta": {
    "nextCursor": "uuid-del-último-comentario",
    "hasMore": true
  }
}
```

### 1.4 Formato de error

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Descripción legible del error",
    "details": {}
  }
}
```

### 1.5 Headers requeridos

| Header | Valor | Notas |
|---|---|---|
| `Content-Type` | `application/json` | En todos los requests con body |
| `Authorization` | `Bearer <accessToken>` | En endpoints protegidos |

### 1.6 Credenciales

Todos los requests deben incluir `credentials: 'include'` para enviar la cookie httpOnly del refresh token.

---

## 2. Autenticación

> **Nota:** Los endpoints de auth NO llevan prefijo `/api`.

### 2.1 Obtener URL de OAuth

```
GET /auth/google
```

**Auth:** No  
**Rate Limit:** 10 req/min por IP

**Response `302`:** Redirige al consent screen de Google.

> **Variante frontend:** El frontend usa `GET /auth/oauth-url` que devuelve `{ "url": "..." }` en lugar de un redirect directo. El backend debe implementar uno de los dos patrones. Ver [sección 9](#9-discrepancias-backend--frontend).

---

### 2.2 Callback de OAuth

```
GET /auth/google/callback?code={authorization_code}
```

**Auth:** No  
**Rate Limit:** 10 req/min por IP

**Response `200`:**

```json
{
  "accessToken": "eyJhbGciOi...",
  "user": {
    "id": "uuid",
    "name": "Oliver Pérez",
    "email": "oliver@empresa.com",
    "role": "admin",
    "createdAt": "2026-04-27T10:00:00.000Z",
    "updatedAt": "2026-04-27T10:00:00.000Z"
  }
}
```

El **refresh token** se setea automáticamente como cookie httpOnly.

**Response `403`:** Email no aprovisionado en el sistema.

> **Variante frontend:** El frontend envía `POST /auth/callback` con `{ "code": "..." }` en el body. Ver [sección 9](#9-discrepancias-backend--frontend).

---

### 2.3 Refresh Token

```
POST /auth/refresh
```

**Auth:** No (usa cookie httpOnly)  
**Rate Limit:** 20 req/min por userId

**Response `200`:**

```json
{
  "accessToken": "eyJhbGciOi..."
}
```

**Response `401`:** Refresh token inválido o expirado.

**Comportamiento especial (EC-A):** Si múltiples tabs llaman a este endpoint simultáneamente, el backend usa un lock en Redis para evitar doble rotación del refresh token.

---

### 2.4 Logout

```
POST /auth/logout
```

**Auth:** Sí  
**Rate Limit:** 10 req/min por userId

**Response `204`:** Sin body. El refresh token se invalida en Redis y se limpia la cookie.

---

## 3. Usuarios

### 3.1 Listar usuarios

```
GET /api/users
```

**Auth:** Sí  
**Rol:** Todos

**Response `200`:**

```json
{
  "data": [
    {
      "id": "uuid",
      "name": "Oliver Pérez",
      "email": "oliver@empresa.com",
      "avatarUrl": "https://...",
      "role": "admin",
      "isActive": true,
      "createdAt": "2026-04-27T10:00:00.000Z",
      "updatedAt": "2026-04-27T10:00:00.000Z"
    }
  ]
}
```

---

### 3.2 Obtener usuario por ID

```
GET /api/users/:id
```

**Auth:** Sí  
**Rol:** Todos

**Response `200`:**

```json
{
  "data": {
    "id": "uuid",
    "name": "Oliver Pérez",
    "email": "oliver@empresa.com",
    "avatarUrl": "https://...",
    "role": "admin",
    "isActive": true,
    "createdAt": "2026-04-27T10:00:00.000Z",
    "updatedAt": "2026-04-27T10:00:00.000Z"
  }
}
```

**Response `404`:** Usuario no encontrado.

---

### 3.3 Obtener usuario actual

```
GET /api/users/me
```

**Auth:** Sí  
**Rol:** Todos

**Response `200`:** Mismo formato que `GET /api/users/:id`.

> Este endpoint se resuelve con el `sub` del JWT. El frontend lo usa para cargar el perfil del usuario autenticado.

---

### 3.4 Crear usuario (aprovisionamiento)

```
POST /api/users
```

**Auth:** Sí  
**Rol:** `admin`

**Request body:**

```json
{
  "name": "Ana García",
  "email": "ana@empresa.com",
  "role": "member"
}
```

| Campo | Tipo | Requerido | Validación |
|---|---|---|---|
| `name` | `string` | Sí | 1–255 caracteres |
| `email` | `string` | Sí | Email válido, único |
| `role` | `"admin" \| "member"` | No | Default: `"member"` |

**Response `201`:**

```json
{
  "data": { /* UserDTO */ }
}
```

**Response `400`:** Validación fallida.  
**Response `409`:** Email ya existe.

---

### 3.5 Editar usuario

```
PATCH /api/users/:id
```

**Auth:** Sí  
**Rol:** Propio o `admin`

**Request body (todos opcionales):**

```json
{
  "name": "Oliver P.",
  "avatarUrl": "https://...",
  "role": "admin"
}
```

| Campo | Tipo | Validación |
|---|---|---|
| `name` | `string` | 1–255 caracteres |
| `avatarUrl` | `string \| null` | URL válida, max 500 chars |
| `role` | `"admin" \| "member"` | Solo `admin` puede cambiar roles |

**Response `200`:**

```json
{
  "data": { /* UserDTO actualizado */ }
}
```

**Response `403`:** Sin permisos (member editando otro usuario, o member cambiando rol).

---

### 3.6 Desactivar usuario

```
DELETE /api/users/:id
```

**Auth:** Sí  
**Rol:** `admin`

**Response `204`:** Sin body. Setea `is_active = false` (soft delete).

**Response `403`:** No es admin.

---

## 4. Tickets

### 4.1 Listar tickets

```
GET /api/tickets
```

**Auth:** Sí  
**Rol:** Todos

**Query params:**

| Parámetro | Tipo | Default | Descripción |
|---|---|---|---|
| `status` | `string` | Todos | Filtro por estado: `todo`, `in_progress`, `review`, `done` |
| `priority` | `string` | Todos | Filtro por prioridad: `low`, `medium`, `high` |
| `assignee_id` | `uuid` | Todos | Filtro por asignado |
| `label` | `string` | Todos | Filtro por etiqueta |
| `created_from` | `YYYY-MM-DD` | — | Fecha de creación desde |
| `created_to` | `YYYY-MM-DD` | — | Fecha de creación hasta |
| `archived` | `boolean` | `false` | `true` para ver archivados (solo admin) |
| `search` | `string` | — | Búsqueda en título y descripción |
| `page` | `integer` | `1` | Página actual |
| `limit` | `integer` | `20` | Resultados por página (max: 100) |

**Response `200`:**

```json
{
  "data": [
    {
      "id": "uuid",
      "title": "Implementar login",
      "description": "Markdown del ticket...",
      "status": "in_progress",
      "priority": "high",
      "isBlocked": false,
      "version": 3,
      "createdBy": {
        "id": "uuid",
        "name": "Oliver Pérez",
        "email": "oliver@empresa.com",
        "role": "admin"
      },
      "assignees": [
        {
          "id": "uuid",
          "name": "Ana García",
          "email": "ana@empresa.com",
          "role": "member"
        }
      ],
      "labels": ["frontend", "urgente"],
      "archivedAt": null,
      "createdAt": "2026-04-27T10:00:00.000Z",
      "updatedAt": "2026-04-27T12:30:00.000Z"
    }
  ],
  "meta": {
    "page": 1,
    "limit": 20,
    "total": 42
  }
}
```

---

### 4.2 Buscar tickets

```
GET /api/tickets/search?q={query}
```

**Auth:** Sí  
**Rol:** Todos

| Parámetro | Tipo | Requerido | Descripción |
|---|---|---|---|
| `q` | `string` | Sí | Texto a buscar en título y descripción |

**Response `200`:** Mismo formato que listar tickets (array de `TicketDTO`).

---

### 4.3 Obtener ticket por ID

```
GET /api/tickets/:id
```

**Auth:** Sí  
**Rol:** Todos

**Response `200`:**

```json
{
  "data": { /* TicketDTO completo con assignees y labels */ }
}
```

**Response `404`:** Ticket no encontrado.

---

### 4.4 Crear ticket

```
POST /api/tickets
```

**Auth:** Sí  
**Rol:** Todos

**Request body:**

```json
{
  "title": "Nuevo ticket",
  "description": "Descripción en markdown",
  "priority": "medium",
  "assigneeIds": ["uuid-1", "uuid-2"],
  "labels": ["backend", "api"]
}
```

| Campo | Tipo | Requerido | Validación |
|---|---|---|---|
| `title` | `string` | Sí | 1–120 caracteres, no vacío |
| `description` | `string` | No | Markdown, max 10,000 chars |
| `priority` | `"low" \| "medium" \| "high"` | Sí | Enum válido |
| `assigneeIds` | `string[]` | No | Array de UUIDs de usuarios activos |
| `labels` | `string[]` | No | Array de strings, cada uno max 100 chars |

**Response `201`:**

```json
{
  "data": { /* TicketDTO con status="todo", version=1 */ }
}
```

`createdBy` se asigna automáticamente del JWT.

---

### 4.5 Editar ticket

```
PATCH /api/tickets/:id
```

**Auth:** Sí  
**Rol:** Creador o `admin`

**Request body (todos opcionales excepto `version`):**

```json
{
  "title": "Título actualizado",
  "description": "Nueva descripción",
  "priority": "high",
  "version": 3
}
```

| Campo | Tipo | Requerido | Validación |
|---|---|---|---|
| `title` | `string` | No | 1–120 caracteres |
| `description` | `string \| null` | No | Max 10,000 chars |
| `priority` | `"low" \| "medium" \| "high"` | No | Enum válido |
| `version` | `number` | **Sí** | Optimistic locking |

**Response `200`:**

```json
{
  "data": { /* TicketDTO con version incrementado */ }
}
```

**Response `409`:** Conflicto de versión.

```json
{
  "error": {
    "code": "CONFLICT",
    "message": "Ticket was modified by another user",
    "details": { "currentVersion": 6 }
  }
}
```

---

### 4.6 Cambiar estado del ticket

```
PATCH /api/tickets/:id/status
```

**Auth:** Sí  
**Rol:** Creador o `admin`

**Request body:**

```json
{
  "status": "in_progress",
  "version": 3
}
```

**Transiciones válidas:**

| Desde | Hacia |
|---|---|
| `todo` | `in_progress` |
| `in_progress` | `review` |
| `in_progress` | `todo` (rollback) |
| `review` | `done` |
| `review` | `in_progress` (rechazo) |

**Response `200`:**

```json
{
  "data": { /* TicketDTO actualizado */ }
}
```

**Response `400`:** Transición de estado inválida.  
**Response `409`:** Conflicto de versión.

---

### 4.7 Toggle bloqueado

```
PATCH /api/tickets/:id/blocked
```

**Auth:** Sí  
**Rol:** Creador o `admin`

**Request body:**

```json
{
  "isBlocked": true,
  "version": 3
}
```

> No se puede bloquear un ticket con status `done`.

**Response `200`:**

```json
{
  "data": { /* TicketDTO actualizado */ }
}
```

**Response `400`:** No se puede bloquear un ticket en estado `done`.  
**Response `409`:** Conflicto de versión.

---

### 4.8 Asignar usuarios

```
POST /api/tickets/:id/assignees
```

**Auth:** Sí  
**Rol:** Creador o `admin`

**Request body:**

```json
{
  "userIds": ["uuid-1", "uuid-2"]
}
```

| Campo | Tipo | Requerido | Validación |
|---|---|---|---|
| `userIds` | `string[]` | Sí | Array de UUIDs, usuarios activos |

**Response `200`:**

```json
{
  "data": { /* TicketDTO con assignees actualizados */ }
}
```

> Dispara notificación `ticket_assigned` a cada usuario nuevo asignado.

---

### 4.9 Desasignar usuario

```
DELETE /api/tickets/:id/assignees/:userId
```

**Auth:** Sí  
**Rol:** Creador o `admin`

**Response `204`:** Sin body.

**Response `404`:** El usuario no estaba asignado.

---

### 4.10 Reemplazar etiquetas

```
PUT /api/tickets/:id/labels
```

**Auth:** Sí  
**Rol:** Creador o `admin`

**Request body:**

```json
{
  "labels": ["frontend", "urgente", "v2"]
}
```

| Campo | Tipo | Requerido | Validación |
|---|---|---|---|
| `labels` | `string[]` | Sí | Cada label 1–100 chars, no vacío |

**Response `200`:**

```json
{
  "data": { /* TicketDTO con labels actualizados */ }
}
```

---

### 4.11 Archivar ticket (soft delete)

```
DELETE /api/tickets/:id
```

**Auth:** Sí  
**Rol:** Creador o `admin`

**Request body:**

```json
{
  "version": 3
}
```

**Response `204`:** Sin body. Setea `archived_at = NOW()`.

**Response `409`:** Conflicto de versión.

---

## 5. Comentarios

### 5.1 Listar comentarios de un ticket

```
GET /api/tickets/:id/comments
```

**Auth:** Sí  
**Rol:** Todos

**Query params:**

| Parámetro | Tipo | Default | Descripción |
|---|---|---|---|
| `cursor` | `uuid` | — | ID del último comentario recibido |
| `limit` | `integer` | `20` | Resultados por página (max: 50) |

> Solo devuelve comentarios no archivados (`archived_at IS NULL`).

**Response `200`:**

```json
{
  "data": [
    {
      "id": "uuid",
      "ticketId": "uuid",
      "author": {
        "id": "uuid",
        "name": "Ana García",
        "avatarUrl": "https://..."
      },
      "body": "Esto ya está listo para review @oliver",
      "createdAt": "2026-04-27T14:00:00.000Z"
    }
  ],
  "meta": {
    "nextCursor": "uuid-del-último",
    "hasMore": true
  }
}
```

---

### 5.2 Crear comentario

```
POST /api/tickets/:id/comments
```

**Auth:** Sí  
**Rol:** Todos

**Request body:**

```json
{
  "body": "Revisé el código, luce bien @ana"
}
```

| Campo | Tipo | Requerido | Validación |
|---|---|---|---|
| `body` | `string` | Sí | 1–10,000 caracteres, no vacío |

**Response `201`:**

```json
{
  "data": { /* CommentDTO */ }
}
```

> Dispara notificaciones:
> - `comment_added` al creador y asignados del ticket.
> - `mention` a usuarios referenciados con `@handle`.

---

### 5.3 Archivar comentario (soft delete)

```
DELETE /api/comments/:commentId
```

**Auth:** Sí  
**Rol:** Autor o `admin`

**Response `204`:** Sin body. Setea `archived_at = NOW()`.

**Response `403`:** No es el autor ni admin.  
**Response `404`:** Comentario no encontrado.

---

## 6. Métricas

### 6.1 Tickets por estado

```
GET /api/metrics/by-status
```

**Auth:** Sí

**Query params comunes:** `from`, `to`, `status[]`, `assignee_id` (ver [6.4](#64-filtros-comunes)).

**Response `200`:**

```json
{
  "data": {
    "byStatus": [
      { "status": "todo", "count": 12 },
      { "status": "in_progress", "count": 8 },
      { "status": "review", "count": 5 },
      { "status": "done", "count": 30 }
    ]
  }
}
```

---

### 6.2 Tickets por miembro

```
GET /api/metrics/by-member
```

**Auth:** Sí

**Query params comunes:** `from`, `to`, `status[]`, `assignee_id`.

**Response `200`:**

```json
{
  "data": {
    "byMember": [
      {
        "user": {
          "id": "uuid",
          "name": "Oliver Pérez",
          "email": "oliver@empresa.com",
          "role": "admin"
        },
        "count": 15
      }
    ]
  }
}
```

---

### 6.3 Tickets cerrados por mes

```
GET /api/metrics/closed-by-month
```

**Auth:** Sí

**Query params comunes:** `from`, `to`, `status[]`, `assignee_id`.

**Response `200`:**

```json
{
  "data": {
    "closedByMonth": [
      { "month": "2026-01", "count": 22 },
      { "month": "2026-02", "count": 18 },
      { "month": "2026-03", "count": 31 },
      { "month": "2026-04", "count": 15 }
    ]
  }
}
```

---

### 6.4 Filtros comunes de métricas

| Parámetro | Tipo | Requerido | Default |
|---|---|---|---|
| `from` | `YYYY-MM-DD` | No | Primer día del mes en curso |
| `to` | `YYYY-MM-DD` | No | Hoy |
| `status` | `string[]` | No | Todos (se repite el param: `?status=todo&status=done`) |
| `assignee_id` | `uuid` | No | Todos |

---

### 6.5 Exportar CSV

```
GET /api/metrics/export
```

**Auth:** Sí  
**Rate Limit:** 5 req/min por userId

**Query params:** Mismos filtros comunes ([6.4](#64-filtros-comunes)).

**Response `200`:**

```
Content-Type: text/csv; charset=utf-8
Content-Disposition: attachment; filename="minijira-metrics-2026-04.csv"
```

**Columnas del CSV (en orden):**

| Columna | Tipo | Descripción |
|---|---|---|
| `ticket_id` | UUID | ID del ticket |
| `title` | string | Título |
| `status` | enum | Estado actual |
| `priority` | enum | Prioridad |
| `assignees` | string | Nombres separados por `;` |
| `labels` | string | Etiquetas separadas por `;` |
| `created_by` | string | Nombre del creador |
| `created_at` | ISO 8601 | Fecha de creación (UTC) |
| `closed_at` | ISO 8601 | Fecha de cierre (vacío si no cerrado) |
| `archived` | boolean | `true` / `false` |

> El CSV se transmite con `res.write()` fila a fila (streaming, RFC 4180).

---

### 6.6 Endpoint unificado de métricas (variante frontend)

El frontend también espera poder consumir las tres métricas en un solo request:

```
GET /api/metrics
```

**Response `200`:**

```json
{
  "data": {
    "byStatus": [ ... ],
    "byMember": [ ... ],
    "closedByMonth": [ ... ]
  }
}
```

> Ver [sección 9](#9-discrepancias-backend--frontend).

---

## 7. Modelos de Datos (DTOs)

### 7.1 UserDTO

```typescript
{
  id: string;            // UUID
  name: string;
  email: string;
  avatarUrl: string | null;
  role: "admin" | "member";
  isActive: boolean;
  createdAt: string;     // ISO 8601
  updatedAt: string;     // ISO 8601
}
```

### 7.2 UserSummary (nested en Ticket)

```typescript
{
  id: string;
  name: string;
  email: string;
  role: "admin" | "member";
}
```

### 7.3 TicketDTO

```typescript
{
  id: string;
  title: string;
  description: string | null;
  status: "todo" | "in_progress" | "review" | "done";
  priority: "low" | "medium" | "high";
  isBlocked: boolean;
  version: number;
  createdBy: UserSummary;    // Objeto, NO uuid string
  assignees: UserSummary[];
  labels: string[];
  archivedAt: string | null; // ISO 8601
  createdAt: string;         // ISO 8601
  updatedAt: string;         // ISO 8601
}
```

### 7.4 CommentDTO

```typescript
{
  id: string;
  ticketId: string;
  author: {
    id: string;
    name: string;
    avatarUrl: string | null;
  };
  body: string;
  createdAt: string;  // ISO 8601
}
```

### 7.5 ApiResponse\<T\>

```typescript
{
  data: T;
  meta?: PaginationMeta | CursorMeta;
}
```

### 7.6 PaginationMeta

```typescript
{
  page: number;
  limit: number;
  total: number;
}
```

### 7.7 CursorMeta

```typescript
{
  nextCursor: string | null;
  hasMore: boolean;
}
```

### 7.8 ApiError

```typescript
{
  error: {
    code: string;
    message: string;
    details?: unknown;
  }
}
```

---

## 8. Códigos de Error

### 8.1 Códigos HTTP

| Código | Significado | Cuándo |
|---|---|---|
| `200` | Éxito | GET, PATCH |
| `201` | Creado | POST que crea recurso |
| `204` | Sin contenido | DELETE exitoso |
| `400` | Bad Request | Validación fallida, transición de estado inválida |
| `401` | No autenticado | Token ausente o expirado |
| `403` | Prohibido | Sin permisos, email no aprovisionado |
| `404` | No encontrado | Recurso no existe |
| `409` | Conflicto | Versión de optimistic locking no coincide, email duplicado |
| `429` | Rate limited | Excedió límite de requests |
| `500` | Error interno | Error no controlado |

### 8.2 Códigos de error de negocio

| Código (`error.code`) | HTTP | Descripción |
|---|---|---|
| `VALIDATION_ERROR` | 400 | Campos inválidos en el body |
| `INVALID_STATUS_TRANSITION` | 400 | Transición de estado no permitida |
| `CANNOT_BLOCK_DONE_TICKET` | 400 | No se puede bloquear ticket en `done` |
| `UNAUTHORIZED` | 401 | Token inválido o expirado |
| `FORBIDDEN` | 403 | Sin permisos para esta acción |
| `ACCOUNT_NOT_PROVISIONED` | 403 | Email no existe en el sistema |
| `NOT_FOUND` | 404 | Recurso no existe |
| `CONFLICT` | 409 | Conflicto de versión (optimistic locking) |
| `DUPLICATE_EMAIL` | 409 | Email ya registrado |
| `RATE_LIMITED` | 429 | Demasiados requests |

---

## 9. Discrepancias Backend ↔ Frontend

> **Acción requerida:** Resolver antes de integración. El frontend ya está implementado con estas rutas.

### 9.1 Autenticación — Rutas y patrón

| Aspecto | Backend (spec) | Frontend (implementado) | Decisión sugerida |
|---|---|---|---|
| Obtener URL OAuth | `GET /auth/google` → redirect 302 | `GET /auth/oauth-url` → `{ url }` | **Adoptar frontend:** devolver JSON con URL en vez de redirect. SPAs manejan mejor la navegación. |
| Callback OAuth | `GET /auth/google/callback?code=...` | `POST /auth/callback` con `{ code }` en body | **Adoptar frontend:** POST es más seguro (el code no queda en logs del servidor). |

### 9.2 Usuarios — Endpoint `/me`

| Backend (spec) | Frontend (implementado) |
|---|---|
| No definido | `GET /api/users/me` y `PATCH /api/users/me` |

**Decisión sugerida:** Implementar `/api/users/me` — es estándar en APIs con auth. Resuelve el ID del usuario desde el JWT.

### 9.3 Tickets — `createdBy` como objeto vs string

| Backend DTO | Frontend tipo |
|---|---|
| `createdBy: string` (UUID) | `createdBy: UserSummary` (objeto) |

**Decisión sugerida:** Adoptar frontend. Devolver `UserSummary` embebido evita N+1 en el cliente.

### 9.4 Tickets — Búsqueda

| Backend (spec) | Frontend (implementado) |
|---|---|
| No definido | `GET /api/tickets/search?q=...` |

**Decisión sugerida:** Implementar como endpoint dedicado o como query param `search` en `GET /api/tickets`.

### 9.5 Tickets — Filtro `archived`

| Backend (spec) | Frontend (implementado) |
|---|---|
| No definido como query param | `GET /api/tickets?archived=false` |

**Decisión sugerida:** Agregar query param `archived` (boolean). Default `false`.

### 9.6 Tickets — Update unificado

| Backend (spec) | Frontend (implementado) |
|---|---|
| Endpoints separados: `/status`, `/blocked`, `/assignees`, `/labels` | Un solo `PATCH /api/tickets/:id` con `UpdateTicketDTO` que incluye `status`, `isBlocked`, `assigneeIds`, `labels` |

**Decisión sugerida:** Soportar ambos. El `PATCH` general puede aceptar campos de status/blocked/assignees/labels para conveniencia del frontend, y mantener los endpoints granulares para operaciones atómicas.

### 9.7 Métricas — Endpoint unificado

| Backend (spec) | Frontend (implementado) |
|---|---|
| 3 endpoints separados: `/by-status`, `/by-member`, `/closed-by-month` | 1 endpoint: `GET /api/metrics` que devuelve todo |

**Decisión sugerida:** Implementar `GET /api/metrics` como endpoint agregador. Opcionalmente mantener los individuales.

### 9.8 Comentarios — Campo `archivedAt`

| Backend DTO (`CommentDTO`) | Frontend tipo (`Comment`) |
|---|---|
| No incluye `archivedAt` (filtra en query) | Incluye `archivedAt: string \| null` |

**Decisión sugerida:** Incluir `archivedAt` en la respuesta. Aunque la API filtra archivados, el campo permite lógica condicional en el frontend.

---

## Apéndice A — Resumen de Endpoints

| Método | Ruta | Descripción |
|---|---|---|
| `GET` | `/auth/oauth-url` | Obtener URL de OAuth |
| `POST` | `/auth/callback` | Callback OAuth con code |
| `POST` | `/auth/refresh` | Renovar access token |
| `POST` | `/auth/logout` | Cerrar sesión |
| `GET` | `/api/users` | Listar usuarios |
| `GET` | `/api/users/me` | Usuario actual |
| `GET` | `/api/users/:id` | Detalle de usuario |
| `POST` | `/api/users` | Crear usuario |
| `PATCH` | `/api/users/:id` | Editar usuario |
| `PATCH` | `/api/users/me` | Editar perfil propio |
| `DELETE` | `/api/users/:id` | Desactivar usuario |
| `GET` | `/api/tickets` | Listar tickets (con filtros) |
| `GET` | `/api/tickets/search` | Buscar tickets |
| `GET` | `/api/tickets/:id` | Detalle de ticket |
| `POST` | `/api/tickets` | Crear ticket |
| `PATCH` | `/api/tickets/:id` | Editar ticket |
| `PATCH` | `/api/tickets/:id/status` | Cambiar estado |
| `PATCH` | `/api/tickets/:id/blocked` | Toggle bloqueado |
| `POST` | `/api/tickets/:id/assignees` | Asignar usuarios |
| `DELETE` | `/api/tickets/:id/assignees/:userId` | Desasignar usuario |
| `PUT` | `/api/tickets/:id/labels` | Reemplazar etiquetas |
| `DELETE` | `/api/tickets/:id` | Archivar ticket |
| `GET` | `/api/tickets/:id/comments` | Listar comentarios |
| `POST` | `/api/tickets/:id/comments` | Crear comentario |
| `DELETE` | `/api/comments/:commentId` | Archivar comentario |
| `GET` | `/api/metrics` | Métricas unificadas |
| `GET` | `/api/metrics/by-status` | Tickets por estado |
| `GET` | `/api/metrics/by-member` | Tickets por miembro |
| `GET` | `/api/metrics/closed-by-month` | Cerrados por mes |
| `GET` | `/api/metrics/export` | Exportar CSV |
