#!/usr/bin/env bash
set -e

cd "$(dirname "$0")"

if ! command -v node >/dev/null 2>&1; then
  echo "Error: Node.js no está instalado." >&2
  exit 1
fi

if [ ! -d node_modules ]; then
  echo "Instalando dependencias..."
  npm install --no-audit --no-fund
fi

PORT="${PORT:-3000}"

if command -v ss >/dev/null 2>&1; then
  PID=$(ss -lptn "sport = :$PORT" 2>/dev/null | grep -oP 'pid=\K[0-9]+' | head -1)
  if [ -n "$PID" ]; then
    echo "Deteniendo proceso anterior en el puerto $PORT (PID $PID)"
    kill "$PID" 2>/dev/null || true
    sleep 1
  fi
fi

echo "Iniciando Pronunciador en http://localhost:$PORT"
exec node server.js
