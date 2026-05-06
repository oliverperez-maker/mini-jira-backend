#!/bin/bash
set -e

# =============================================================================
# cleanup.sh — Limpia datos de test y archivos temporales
# Uso: ./scripts/cleanup.sh [--dry-run]
# =============================================================================

DRY_RUN=false
for arg in "$@"; do
  case $arg in
    --dry-run) DRY_RUN=true ;;
  esac
done

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(dirname "$SCRIPT_DIR")"

# Cargar variables de entorno
if [[ -f "$PROJECT_ROOT/.env" ]]; then
  set -a
  source "$PROJECT_ROOT/.env"
  set +a
fi

DATABASE_URL="${DATABASE_URL:-postgresql://user:password@localhost:5432/minijira}"

# ---------- SQL: Truncar tablas en orden correcto de FK ----------
read -r -d '' SQL << 'EOF' || true
TRUNCATE TABLE notifications, comments, ticket_labels, ticket_assignees, tickets, projects, users CASCADE;
EOF

echo "🧹 cleanup.sh — Limpiando datos de test y temporales..."

# ---------- 1. Truncar tablas ----------
if [[ "$DRY_RUN" == "true" ]]; then
  echo "[DRY-RUN] SQL que se ejecutaría:"
  echo "  $SQL"
else
  echo "🗄️  Truncando tablas en orden de FK..."
  echo "$SQL" | psql "$DATABASE_URL"
  echo "   Tablas truncadas."
fi

# ---------- 2. Borrar archivos en tmp/ ----------
TMP_DIR="$PROJECT_ROOT/tmp"

if [[ -d "$TMP_DIR" ]]; then
  if [[ "$DRY_RUN" == "true" ]]; then
    echo "[DRY-RUN] Borraría contenido de: $TMP_DIR/"
    ls "$TMP_DIR" 2>/dev/null || echo "  (directorio vacío)"
  else
    echo "🗑️  Limpiando $TMP_DIR/..."
    rm -rf "${TMP_DIR:?}/"*
    echo "   Archivos temporales eliminados."
  fi
else
  echo "📂 Directorio tmp/ no existe, nada que limpiar."
fi

echo ""
echo "✅ cleanup.sh completado."
