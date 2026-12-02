#!/usr/bin/env bash
# Makes an existing account an admin (or takes it away with --remove). Admins can make invite
# links, set the Claude API key and remove users, plans and posts. Run on the server:
#   scripts/make-admin.sh you@example.com
#   scripts/make-admin.sh you@example.com --remove
set -euo pipefail
cd "$(dirname "$0")/.."
email="${1:?Usage: scripts/make-admin.sh EMAIL [--remove]}"
[[ "$email" =~ ^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+$ ]] || { echo "That does not look like an email address."; exit 1; }
[ $# -le 2 ] || { echo "Too many arguments. Usage: scripts/make-admin.sh EMAIL [--remove]" >&2; exit 1; }
case "${2:-}" in
  "") flag=1 ;;
  --remove) flag=0 ;;
  *) echo "Unknown option: $2 (use --remove)" >&2; exit 1 ;;
esac
# Only plain email characters get past the check above, so the address is safe inside the SQL.
# shellcheck disable=SC2016 # expanded inside the container
n=$(docker compose exec -T -e EMAIL="$email" -e FLAG="$flag" db sh -c \
  'MYSQL_PWD="$MYSQL_PASSWORD" mysql -h127.0.0.1 -ulearning learning_ai_db -N -e "SET @e = LOWER(\"$EMAIL\"); UPDATE users SET isAdmin = $FLAG WHERE email = @e; SELECT ROW_COUNT();"')
case "$n" in *1) echo "Done. Sign out and back in to see the change." ;; *) echo "No account with that email (or it was already set)."; exit 1 ;; esac
