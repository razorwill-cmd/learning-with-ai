#!/usr/bin/env bash
# Removes only accounts made by the tests.
cd "$(dirname "$0")/.." || exit 1
docker compose exec -T db sh -c 'MYSQL_PWD="$MYSQL_PASSWORD" mysql -h127.0.0.1 -ulearning learning_ai_db' <<'SQL'
delete from forum_comments where userId in (select id from users where email like 'smoketest%@example.invalid');
delete from forum_posts where userId in (select id from users where email like 'smoketest%@example.invalid');
delete from users where email like 'smoketest%@example.invalid';
delete from ai_usage where userId not in (select id from users);
SQL
