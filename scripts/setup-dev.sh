#!/bin/bash
set -e

# =============================================================================
# setup-dev.sh — Configura el entorno de desarrollo local
# Uso: ./scripts/setup-dev.sh [--dry-run]
# =============================================================================

DRY_RUN=false
for arg in "$@"; do
  case $arg in
    --dry-run) DRY_RUN=true ;;
  esac
done

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(dirname "$SCRIPT_DIR")"

cd "$PROJECT_ROOT"

echo "🔧 setup-dev.sh — Configurando entorno de desarrollo..."

# ---------- 1. Crear .env si no existe ----------
if [[ ! -f ".env" ]]; then
  if [[ "$DRY_RUN" == "true" ]]; then
    echo "[DRY-RUN] Crearía .env desde .env.example"
  else
    cp .env.example .env
    echo "📄 .env creado desde .env.example — edita los valores según tu entorno."
  fi
else
  echo "📄 .env ya existe, no se sobreescribe."
fi

# ---------- 2. Instalar dependencias ----------
if [[ "$DRY_RUN" == "true" ]]; then
  echo "[DRY-RUN] Ejecutaría: pnpm install"
else
  echo "📦 Instalando dependencias con pnpm..."
  pnpm install
fi

# ---------- 3. Ejecutar migraciones de Drizzle ----------
# Cargar .env para DATABASE_URL
if [[ -f ".env" ]]; then
  set -a
  source .env
  set +a
fi

if [[ "$DRY_RUN" == "true" ]]; then
  echo "[DRY-RUN] Ejecutaría: pnpm drizzle-kit migrate"
else
  echo "🗄️  Ejecutando migraciones de Drizzle..."
  pnpm drizzle-kit migrate
fi

# ---------- 4. Verificar conexión a BD ----------
DATABASE_URL="${DATABASE_URL:-postgresql://user:password@localhost:5432/minijira}"

if [[ "$DRY_RUN" == "true" ]]; then
  echo "[DRY-RUN] Verificaría conexión a la BD con: psql $DATABASE_URL -c 'SELECT 1'"
else
  echo "🏓 Verificando conexión a la base de datos..."
  if psql "$DATABASE_URL" -c "SELECT 1;" > /dev/null 2>&1; then
    echo "✅ Base de datos responde correctamente."
  else
    echo "❌ No se pudo conectar a la base de datos. Verifica DATABASE_URL en .env"
    exit 1
  fi
fi

echo ""
echo "✅ setup-dev.sh completado. Ejecuta 'pnpm dev' para iniciar el servidor."
