#!/usr/bin/env bash
set -euo pipefail

# ============================================================
# Mini Jira — Database Seed Script
# Idempotente: TRUNCA todas las tablas antes de insertar.
# Uso: ./seed.sh [--dry-run]
# ============================================================

# --- Colores ---
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
CYAN='\033[0;36m'
NC='\033[0m' # No Color

# --- Flags ---
DRY_RUN=false
if [[ "${1:-}" == "--dry-run" ]]; then
  DRY_RUN=true
  echo -e "${YELLOW}⚠  Modo DRY-RUN: no se ejecutarán cambios en la base de datos.${NC}"
  echo ""
fi

# --- Cargar .env si existe ---
ENV_FILE="$(dirname "$0")/.env"
if [[ -f "$ENV_FILE" ]]; then
  # shellcheck disable=SC2046
  export $(grep -v '^#' "$ENV_FILE" | grep -v '^\s*$' | xargs)
fi

# --- Validar DATABASE_URL ---
if [[ -z "${DATABASE_URL:-}" ]]; then
  echo -e "${RED}✗ DATABASE_URL no está definida. Configura .env o exporta la variable.${NC}"
  exit 1
fi

# --- Detectar método de conexión ---
USE_SUPABASE=false
if command -v supabase &>/dev/null; then
  USE_SUPABASE=true
  echo -e "${CYAN}ℹ  Supabase CLI detectado — se usará 'supabase db execute'.${NC}"
else
  if ! command -v psql &>/dev/null; then
    echo -e "${RED}✗ No se encontró 'psql' ni 'supabase'. Instala uno de los dos.${NC}"
    exit 1
  fi
  echo -e "${CYAN}ℹ  Usando psql directo con DATABASE_URL.${NC}"
fi

# --- Función para ejecutar SQL ---
exec_sql() {
  local sql="$1"
  if [[ "$DRY_RUN" == true ]]; then
    echo -e "${BLUE}  [SQL]${NC} $sql"
    return 0
  fi

  if [[ "$USE_SUPABASE" == true ]]; then
    echo "$sql" | supabase db execute --stdin
  else
    echo "$sql" | psql "$DATABASE_URL" -v ON_ERROR_STOP=1 --no-psqlrc -q
  fi
}

# --- Helper para mostrar progreso ---
step() {
  local msg="$1"
  echo -e "${GREEN}▸${NC} ${msg}"
}

success() {
  local msg="$1"
  echo -e "${GREEN}✓${NC} ${msg}"
}

# --- UUIDs fijos para seed (determinísticos) ---
U1="00000000-0000-4000-a000-000000000001"
U2="00000000-0000-4000-a000-000000000002"
U3="00000000-0000-4000-a000-000000000003"

P1="00000000-0000-4000-b000-000000000001"
P2="00000000-0000-4000-b000-000000000002"

T1="00000000-0000-4000-c000-000000000001"
T2="00000000-0000-4000-c000-000000000002"
T3="00000000-0000-4000-c000-000000000003"
T4="00000000-0000-4000-c000-000000000004"
T5="00000000-0000-4000-c000-000000000005"

C1="00000000-0000-4000-d000-000000000001"
C2="00000000-0000-4000-d000-000000000002"
C3="00000000-0000-4000-d000-000000000003"

N1="00000000-0000-4000-e000-000000000001"
N2="00000000-0000-4000-e000-000000000002"

# ============================================================
# PASO 1: Truncar tablas (orden por dependencias FK)
# ============================================================
step "Truncando tablas existentes..."

exec_sql "
TRUNCATE TABLE
  notifications,
  comments,
  ticket_labels,
  ticket_assignees,
  tickets,
  projects,
  users
CASCADE;
"

success "Tablas truncadas."

# ============================================================
# PASO 2: Insertar usuarios
# ============================================================
step "Insertando usuarios..."

exec_sql "
INSERT INTO users (id, name, email, avatar_url, role, is_active) VALUES
  ('$U1', 'Ana García', 'ana.garcia@minijira.com', 'https://i.pravatar.cc/150?u=ana', 'admin', true),
  ('$U2', 'Carlos López', 'carlos.lopez@minijira.com', 'https://i.pravatar.cc/150?u=carlos', 'member', true),
  ('$U3', 'María Torres', 'maria.torres@minijira.com', 'https://i.pravatar.cc/150?u=maria', 'member', true);
"

success "3 usuarios insertados."

# ============================================================
# PASO 3: Insertar proyectos
# ============================================================
step "Insertando proyectos..."

exec_sql "
INSERT INTO projects (id, name, description, owner_id, is_archived) VALUES
  ('$P1', 'Mini Jira Backend', 'API REST para el sistema de gestión de tickets', '$U1', false),
  ('$P2', 'Mini Jira Frontend', 'Interfaz de usuario con React y TypeScript', '$U1', false);
"

success "2 proyectos insertados."

# ============================================================
# PASO 4: Insertar tickets
# ============================================================
step "Insertando tickets..."

exec_sql "
INSERT INTO tickets (id, title, description, status, priority, is_blocked, version, created_by, project_id) VALUES
  ('$T1', 'Configurar CI/CD', 'Configurar pipeline de integración continua con GitHub Actions', 'done', 'high', false, 2, '$U1', '$P1'),
  ('$T2', 'Implementar autenticación OAuth', 'Integrar Google OAuth 2.0 para login de usuarios', 'in_progress', 'high', false, 1, '$U1', '$P1'),
  ('$T3', 'Diseñar dashboard de métricas', 'Crear wireframes y componentes del dashboard', 'todo', 'medium', false, 1, '$U2', '$P2'),
  ('$T4', 'Agregar búsqueda de tickets', 'Full-text search con PostgreSQL', 'review', 'medium', false, 1, '$U2', '$P1'),
  ('$T5', 'Optimizar rendimiento del board', 'Virtualizar lista de tickets para mejorar FPS', 'todo', 'low', true, 1, '$U3', '$P2');
"

success "5 tickets insertados."

# ============================================================
# PASO 5: Insertar asignaciones de tickets
# ============================================================
step "Insertando asignaciones..."

exec_sql "
INSERT INTO ticket_assignees (ticket_id, user_id) VALUES
  ('$T1', '$U1'),
  ('$T2', '$U2'),
  ('$T2', '$U3'),
  ('$T3', '$U3'),
  ('$T4', '$U2'),
  ('$T5', '$U3');
"

success "6 asignaciones insertadas."

# ============================================================
# PASO 6: Insertar labels
# ============================================================
step "Insertando labels..."

exec_sql "
INSERT INTO ticket_labels (ticket_id, label) VALUES
  ('$T1', 'devops'),
  ('$T1', 'infra'),
  ('$T2', 'auth'),
  ('$T2', 'backend'),
  ('$T3', 'design'),
  ('$T3', 'frontend'),
  ('$T4', 'backend'),
  ('$T4', 'search'),
  ('$T5', 'performance'),
  ('$T5', 'frontend');
"

success "10 labels insertados."

# ============================================================
# PASO 7: Insertar comentarios
# ============================================================
step "Insertando comentarios..."

exec_sql "
INSERT INTO comments (id, ticket_id, author_id, body) VALUES
  ('$C1', '$T2', '$U2', 'Ya tengo el client_id de Google configurado. Falta integrar el callback.'),
  ('$C2', '$T2', '$U1', 'Perfecto, revisa que el redirect_uri coincida con lo configurado en la consola de Google.'),
  ('$C3', '$T4', '$U3', 'Propongo usar ts_vector con un índice GIN para la búsqueda full-text.');
"

success "3 comentarios insertados."

# ============================================================
# PASO 8: Insertar notificaciones
# ============================================================
step "Insertando notificaciones..."

exec_sql "
INSERT INTO notifications (id, type, recipient_id, ticket_id, comment_id, status, attempts) VALUES
  ('$N1', 'comment_added', '$U1', '$T2', '$C1', 'sent', 1),
  ('$N2', 'ticket_assigned', '$U3', '$T3', NULL, 'pending', 0);
"

success "2 notificaciones insertadas."

# ============================================================
# Resumen
# ============================================================
echo ""
echo -e "${GREEN}════════════════════════════════════════${NC}"
if [[ "$DRY_RUN" == true ]]; then
  echo -e "${YELLOW}  DRY-RUN completado — ningún dato fue modificado.${NC}"
else
  echo -e "${GREEN}  ✓ Seed completado exitosamente.${NC}"
fi
echo -e "${GREEN}════════════════════════════════════════${NC}"
echo ""
echo -e "  Usuarios:        ${CYAN}3${NC}"
echo -e "  Proyectos:       ${CYAN}2${NC}"
echo -e "  Tickets:         ${CYAN}5${NC}"
echo -e "  Asignaciones:    ${CYAN}6${NC}"
echo -e "  Labels:          ${CYAN}10${NC}"
echo -e "  Comentarios:     ${CYAN}3${NC}"
echo -e "  Notificaciones:  ${CYAN}2${NC}"
echo ""
