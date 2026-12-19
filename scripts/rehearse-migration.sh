#!/usr/bin/env bash
# Restores a backup into the separate test copy, starts the new backend on it, and compares the result.
set -euo pipefail
backup=$(realpath "${1:?Usage: scripts/rehearse-migration.sh BACKUP.sql.gz}")
cd "$(dirname "$0")/.."
dc() { docker compose -p lwa-test -f compose.yaml -f tests/e2e/compose.test.yaml "$@"; }
TMP=$(mktemp -d)
trap 'rm -rf -- "$TMP"; dc down -v >/dev/null 2>&1' EXIT
# shellcheck disable=SC2016 # $MYSQL_PASSWORD is expanded inside the container
sql() { dc exec -T db sh -c 'MYSQL_PWD="$MYSQL_PASSWORD" mysql -h127.0.0.1 -ulearning learning_ai_db -N'; }
dc up -d --wait db >/dev/null 2>&1
# shellcheck disable=SC2016 # expanded inside the container
gunzip -c "$backup" | dc exec -T db sh -c 'MYSQL_PWD="$MYSQL_PASSWORD" mysql --max_allowed_packet=128M -h127.0.0.1 -ulearning learning_ai_db'
dc up -d --build backend >/dev/null 2>&1
for _ in $(seq 40); do dc logs --no-log-prefix backend 2>/dev/null | grep 'listening' >/dev/null && break; sleep 1; done
dc logs --no-log-prefix backend | grep -E 'migration|Copied|rror' || true
echo "--- restart must not repeat anything"; dc restart backend >/dev/null 2>&1; sleep 5; dc logs --no-log-prefix --since 6s backend | grep -E 'migration|Copied|rror' || echo "nothing repeated"
echo "--- compare"
echo "select json_object('id',id,'m',modules) from learning_plans;" | sql > "$TMP/old"
echo "select json_object('plan',m.planId,'pos',m.position,'title',m.title,'quiz',m.quiz,'passed',(select max(passed) from quiz_progress q where q.moduleId=m.id)) from plan_modules m order by m.planId,m.position;" | sql > "$TMP/mods"
echo "select json_object('plan',m.planId,'mp',m.position,'pos',l.position,'title',l.title,'desc',l.description,'concepts',l.concepts,'content',l.contentParts,'ex',l.exercises,'done',(select count(*) from lesson_progress p where p.lessonId=l.id)) from plan_lessons l join plan_modules m on m.id=l.moduleId order by m.planId,m.position,l.position;" | sql > "$TMP/les"
python3 -I - "$TMP/old" "$TMP/mods" "$TMP/les" <<'P'
import json,sys
un=lambda s: json.loads(s.replace('\\\\','\\'))
rd=lambda f:[un(l) for l in open(f) if l.strip()]
old,mods,les=map(rd,sys.argv[1:4]); bad=0; M=L=C=D=0
for p in old:
    for mi,m in enumerate(p['m'] or []):
        M+=1; n=[x for x in mods if x['plan']==p['id'] and x['pos']==mi]
        if len(n)!=1 or n[0]['title']!=m['title'] or (m.get('quiz') or None)!=n[0]['quiz'] or bool(m.get('quizPassed'))!=bool(n[0]['passed']): bad+=1; print('module differs',mi)
        for li,l in enumerate(m.get('lessons') or []):
            L+=1; n=[x for x in les if x['plan']==p['id'] and x['mp']==mi and x['pos']==li]
            C+=bool(l.get('contentParts')); D+=bool(l.get('completed'))
            if len(n)!=1 or n[0]['title']!=l['title'] or n[0]['desc']!=l['description'] or n[0]['concepts']!=l['concepts'] or (l.get('contentParts') or None)!=n[0]['content'] or (l.get('exercises') or None)!=n[0]['ex'] or bool(l.get('completed'))!=bool(n[0]['done']): bad+=1; print('lesson differs',mi,li)
print(f'plans {len(old)}, modules {M}, lessons {L}, with content {C}, finished {D}, DIFFERENCES {bad}, extra {len(mods)-M+len(les)-L}')
sys.exit(1 if bad else 0)
P
