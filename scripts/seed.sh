#!/bin/bash
set -e

# =============================================================================
# seed.sh — Inserta datos de prueba: 2 proyectos, 3 usuarios, 5 tickets
# Uso: ./scripts/seed.sh [--dry-run]
# =============================================================================

DRY_RUN=false
for arg in "$@"; do
  case $arg in
    --dry-run) DRY_RUN=true ;;
  esac
done

# Cargar variables de entorno
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(dirname "$SCRIPT_DIR")"

if [[ -f "$PROJECT_ROOT/.env" ]]; then
  set -a
  source "$PROJECT_ROOT/.env"
  set +a
fi

DATABASE_URL="${DATABASE_URL:-postgresql://user:password@localhost:5432/minijira}"

# ---------- SQL ----------
read -r -d '' SQL << 'EOF' || true
-- Truncar tablas en orden correcto de FK (idempotente)
TRUNCATE TABLE notifications, comments, ticket_labels, ticket_assignees, tickets, projects, users CASCADE;

-- ==========================
-- Usuarios (3)
-- ==========================
INSERT INTO users (id, name, email, role, is_active)
VALUES
  ('a0000000-0000-0000-0000-000000000001', 'Alice Admin', 'alice@minijira.com', 'admin', true),
  ('a0000000-0000-0000-0000-000000000002', 'Bob Member', 'bob@minijira.com', 'member', true),
  ('a0000000-0000-0000-0000-000000000003', 'Carol Member', 'carol@minijira.com', 'member', true)
ON CONFLICT (id) DO NOTHING;

-- ==========================
-- Proyectos (2)
-- ==========================
INSERT INTO projects (id, name, description, owner_id)
VALUES
  ('b0000000-0000-0000-0000-000000000001', 'Proyecto Alpha', 'Primer proyecto de prueba', 'a0000000-0000-0000-0000-000000000001'),
  ('b0000000-0000-0000-0000-000000000002', 'Proyecto Beta', 'Segundo proyecto de prueba', 'a0000000-0000-0000-0000-000000000002')
ON CONFLICT (id) DO NOTHING;

-- ==========================
-- Tickets (5) con status variado
-- ==========================
INSERT INTO tickets (id, title, description, status, priority, is_blocked, created_by, project_id)
VALUES
  ('c0000000-0000-0000-0000-000000000001', 'Configurar CI/CD', 'Pipeline inicial', 'todo', 'high', false, 'a0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000001'),
  ('c0000000-0000-0000-0000-000000000002', 'Diseñar modelo de datos', 'Esquema Drizzle', 'in_progress', 'high', false, 'a0000000-0000-0000-0000-000000000002', 'b0000000-0000-0000-0000-000000000001'),
  ('c0000000-0000-0000-0000-000000000003', 'Implementar login OAuth', 'Google Workspace', 'review', 'medium', false, 'a0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000002'),
  ('c0000000-0000-0000-0000-000000000004', 'Escribir tests unitarios', 'Vitest setup', 'done', 'low', false, 'a0000000-0000-0000-0000-000000000003', 'b0000000-0000-0000-0000-000000000002'),
  ('c0000000-0000-0000-0000-000000000005', 'Fix bug en dashboard', 'Error al renderizar métricas', 'todo', 'medium', true, 'a0000000-0000-0000-0000-000000000002', 'b0000000-0000-0000-0000-000000000001')
ON CONFLICT (id) DO NOTHING;
EOF

# ---------- Ejecución ----------
echo "🌱 seed.sh — Insertando datos de prueba..."

if [[ "$DRY_RUN" == "true" ]]; then
  echo "[DRY-RUN] SQL que se ejecutaría:"
  echo "$SQL"
  echo ""
  echo "[DRY-RUN] No se realizaron cambios."
  exit 0
fi

echo "$SQL" | psql "$DATABASE_URL"

echo "✅ Seed completado: 3 usuarios, 2 proyectos, 5 tickets."
