#!/usr/bin/env bash
# Отчёт по игрокам из рабочей базы. Только чтение. Адрес базы никуда не пишется.
set -euo pipefail
cd "$(dirname "$0")"
if [ -z "${DATABASE_URL:-}" ]; then
  printf 'Вставь DATABASE_PUBLIC_URL из Railway (не отобразится) и нажми Enter: '
  read -rs DATABASE_URL
  echo
fi
mkdir -p out
PGOPTIONS='-c default_transaction_read_only=on' psql "$DATABASE_URL" -X -q -f queries/report.sql > out/report.txt 2>&1
echo "Готово: analytics/out/report.txt"
