#!/usr/bin/env bash
# Saves the database to $BACKUP_DIR (default ~/learning-with-ai-backups), private to you. Keeps the newest 14.
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077
out="${BACKUP_DIR:-$HOME/learning-with-ai-backups}"; mkdir -p "$out"
f="$out/db-$(date +%Y%m%d-%H%M%S).sql.gz"
trap 'rm -f -- "$f.part"' EXIT
docker compose exec -T db sh -c 'MYSQL_PWD="$MYSQL_PASSWORD" mysqldump -h127.0.0.1 -ulearning --single-transaction --no-tablespaces --hex-blob --max_allowed_packet=128M learning_ai_db' | gzip > "$f.part"
gunzip -c "$f.part" | tail -1 | grep 'Dump completed' >/dev/null || { echo "Backup is incomplete"; exit 1; }
mv "$f.part" "$f"
# shellcheck disable=SC2012 # file names are always db-DATE.sql.gz
ls -1t "$out"/db-*.sql.gz | tail -n +15 | while IFS= read -r old; do rm -f -- "$old"; done
echo "$f"
