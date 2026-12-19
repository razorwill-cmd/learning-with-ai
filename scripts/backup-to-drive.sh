#!/usr/bin/env bash
# Weekly copy of Learning with AI to the backup drive. Run daily by a systemd timer;
# does nothing when the drive is not connected or the last copy is under 7 days old.
#   scripts/backup-to-drive.sh          back up if due
#   scripts/backup-to-drive.sh --now    back up even if not due
# Each copy: the database, the source code and, when they changed, the Docker images.
# Never copied: .env (API key and passwords).
set -euo pipefail
cd "$(dirname "$0")/.." || exit 1
drive="${BACKUP_DRIVE:-/run/media/${USER:-$(id -un)}/Backup}"
root="$drive/Software/learning-with-ai-backups"
keep=8

mountpoint -q "$drive" || { echo "Backup drive not connected; skipping."; exit 0; }
mkdir -p "$root/images"
last=$(find "$root" -maxdepth 1 -name '20??-??-??' -type d | sort | tail -1)
if [ "${1:-}" != "--now" ] && [ -n "$last" ] && [ "$(find "$last" -maxdepth 0 -mtime -7)" ]; then
  echo "Last copy $(basename "$last") is under 7 days old; nothing to do."; exit 0
fi

day="$root/$(date +%F)"; tmp="$day.part"; img_part=""
trap 'rm -rf -- "$tmp"; [ -n "$img_part" ] && rm -f -- "$img_part"' EXIT
rm -rf "$tmp"; mkdir "$tmp"
db=$(scripts/backup.sh)
cp "$db" "$tmp/database.sql.gz"
git bundle create "$tmp/source-code.bundle" --all 2>/dev/null
git bundle verify "$tmp/source-code.bundle" >/dev/null 2>&1

# Images are saved only when they changed since the last saved set.
imgs="learning-with-ai-backend:latest learning-with-ai-frontend:latest learning-with-ai-reader:latest mysql:8.4"
# shellcheck disable=SC2086 # word splitting of the image list is intended
ids=$(docker image inspect --format '{{.Id}}' $imgs | sha256sum | cut -c1-12)
if [ ! -f "$root/images/$ids.tar.gz" ]; then
  img_part="$root/images/$ids.tar.gz.part"
  # shellcheck disable=SC2086
  docker save $imgs | gzip -6 > "$img_part"
  gzip -t "$img_part"
  mv "$img_part" "$root/images/$ids.tar.gz"
  img_part=""
fi
echo "images/$ids.tar.gz" > "$tmp/images.txt"
sed -e 's#build: ./backend#image: learning-with-ai-backend:latest#' \
    -e 's#build: ./frontend#image: learning-with-ai-frontend:latest#' \
    -e 's#build: ./reader#image: learning-with-ai-reader:latest#' compose.yaml > "$tmp/compose.yaml"
cp scripts/backup-README.txt "$root/README.txt"
cp -R db "$tmp/db"

(cd "$tmp" && sha256sum database.sql.gz source-code.bundle compose.yaml images.txt db/* > SHA256SUMS)
sync
if [ -d "$day" ]; then
  old_day="$day.old.$$"
  mv "$day" "$old_day"
  if mv "$tmp" "$day"; then
    rm -rf "$old_day"
  else
    mv "$old_day" "$day" 2>/dev/null || true
    exit 1
  fi
else
  mv "$tmp" "$day"
fi

# Keep the newest $keep copies, and only the image sets they still use.
find "$root" -maxdepth 1 -name '20??-??-??' -type d | sort | head -n -"$keep" | while IFS= read -r old; do rm -rf "$old"; done
used=$(cat "$root"/20??-??-??/images.txt 2>/dev/null | sort -u)
for f in "$root"/images/*.tar.gz; do
  [ -e "$f" ] || continue
  grep -qxF "images/$(basename "$f")" <<< "$used" || rm -f "$f"
done
sync
echo "Backed up to $day"
