Learning with AI - weekly backups

Made automatically about once a week while this drive is connected.
The newest 8 copies are kept, one folder per date.

Each folder has:
  database.sql.gz      accounts, courses, lessons, progress (PRIVATE, not encrypted)
  source-code.bundle   all code with its history
  compose.yaml, db/    what is needed to start the app
  images.txt           which file in images/ holds the matching Docker images
Not included: .env (your API key and passwords).

To restore on a computer with Docker (copy the date folder and its image file
to your home folder first; do not run it from this drive):
1. docker load -i <the file named in images.txt>
2. Create .env with: ANTHROPIC_API_KEY, DB_PASSWORD, JWT_SECRET
   (make random values with: openssl rand -hex 32)
3. docker compose up -d --wait db
4. gunzip -c database.sql.gz | docker compose exec -T db sh -c 'MYSQL_PWD="$MYSQL_PASSWORD" mysql --max_allowed_packet=128M -h127.0.0.1 -ulearning learning_ai_db'
5. docker compose up -d     then open http://localhost:8095
Warning: on the computer where the app already runs, this uses the same
project name and data. Stop the original first and reuse its .env.

Source code: git clone -b main source-code.bundle learning-with-ai
Check a copy: cd <date folder> && sha256sum -c SHA256SUMS
