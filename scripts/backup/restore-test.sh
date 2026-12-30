#!/usr/bin/env bash
# Prove the backups restore. For each app: fetch the newest backup from R2, load the databases into a
# throwaway Postgres in Docker, check every SQLite file, and print what came back. Touches nothing live.
# Usage: scripts/backup/restore-test.sh [app ...]
set -euo pipefail
cd "$(dirname "$0")/../.."
APPS=("$@"); [ $# -gt 0 ] || APPS=(fare-check miniflux wallabag sparkyfitness linkding n8n media immich)
work=$(mktemp -d "${TMPDIR:-/tmp}/restore-test.XXXXXX")
trap 'docker ps -aq --filter "label=restore-test=$$" | xargs docker rm -fv >/dev/null 2>&1; rm -rf "$work"' EXIT

restore() { # app, extra restic args...
  local app=$1; shift
  OUT="$work/$app" scripts/backup/restic.sh restore latest --host "$app" --target /out --quiet "$@" >/dev/null
}

postgres() { # name, image, user, database
  docker run -d --rm --name "$1" --label "restore-test=$$" -e POSTGRES_HOST_AUTH_METHOD=trust \
    -e POSTGRES_USER="$3" -e POSTGRES_DB="$4" "$2" >/dev/null
  for _ in $(seq 60); do
    # -h: the image's setup phase listens only on a socket, so this waits for the real start.
    docker exec "$1" pg_isready -q -h 127.0.0.1 -U "$3" -d "$4" && return
    sleep 1
  done
  echo "$1 did not start" >&2; return 1
}

counts() { # container, user, database
  local out
  out=$(docker exec "$1" psql -XqAt -v ON_ERROR_STOP=1 -U "$2" -d "$3" -c analyze -c \
    "select count(*)||' tables, '||coalesce(sum(n_live_tup),0)||' rows' from pg_stat_user_tables") || return 1
  case $out in "0 tables"*) echo "the restored database is empty" >&2; return 1 ;; esac
  echo "$out"
}

# Run each command that can fail on its own line. Inside echo "$(...)" a failure is ignored.
check_app() {
  local app=$1 name="restore-test-$$-$1" dir="$work/$1/data" rows errors
  case $app in
    fare-check | miniflux | wallabag | sparkyfitness)
      restore "$app"
      local image=postgres:19-alpine user=restore
      [ "$app" = sparkyfitness ] && image=postgres:18.3-alpine user=sparky
      postgres "$name" "$image" "$user" restored
      if [ -f "$dir/roles.sql" ]; then   # "sparky" itself exists already, so one error is expected
        errors=$(docker exec -i "$name" psql -Xq -U "$user" -d restored < "$dir/roles.sql" 2>&1 | grep -v 'role "sparky" already exists' || true)
        [ -z "$errors" ] || { echo "$errors" >&2; return 1; }
      fi
      local owner=(--no-owner --no-acl); [ "$app" = sparkyfitness ] && owner=()
      docker exec -i "$name" pg_restore --exit-on-error ${owner[@]+"${owner[@]}"} -U "$user" -d restored < "$dir/$app.dump"
      rows=$(counts "$name" "$user" restored)
      echo "$rows, $(find "$dir" -type f | wc -l | tr -d ' ') files" ;;
    immich)   # the photos are too big to fetch every time: load the newest database dump and count the photos
      local dump photos
      dump=$(scripts/backup/restic.sh ls latest --host immich /data/photos/backups | grep 'sql.gz$' | sort | tail -1) || true
      [ -n "$dump" ] || { echo "no database dump in the backup" >&2; return 1; }
      photos=$(scripts/backup/restic.sh ls latest --host immich --recursive /data/photos/library | grep -c '\.[A-Za-z0-9]*$')
      restore immich --include "$dump"
      # The dump makes everything owned by "immich" and does not create that user or the database.
      postgres "$name" ghcr.io/immich-app/postgres:19-vectorchord1.5.0 immich immich
      gunzip -c "$work/immich$dump" | docker exec -i "$name" psql -Xq -v ON_ERROR_STOP=1 --single-transaction -U immich -d immich >/dev/null 2>"$work/immich.err" ||
        { grep -m 3 -E 'ERROR|FATAL|error:' "$work/immich.err" >&2; echo "the database dump did not load" >&2; return 1; }
      rows=$(counts "$name" immich immich)
      echo "$rows from $(basename "$dump"), $photos files listed in library" ;;
    linkding | n8n | media)
      local args=(); [ "$app" = media ] && args=(--include /data/jellyfin --include /data/navidrome)
      restore "$app" ${args[@]+"${args[@]}"}
      python3 - "$dir" <<'PY'
import pathlib, sqlite3, sys
files = [p for p in pathlib.Path(sys.argv[1]).rglob("*") if p.is_file()]
dbs = [p for p in files if p.open("rb").read(16) == b"SQLite format 3\0"]
if not dbs:
    sys.exit("no SQLite database in the backup")
rows = tables = 0
for p in dbs:
    c = sqlite3.connect(p)
    if c.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
        sys.exit(f"{p}: corrupt")
    for (t,) in c.execute("select name from sqlite_master where type='table' and sql not like 'CREATE VIRTUAL%'").fetchall():
        rows += c.execute(f'select count(*) from "{t}"').fetchone()[0]
        tables += 1
print(f"{len(dbs)} SQLite databases, {tables} tables, {rows} rows, {len(files)} files")
PY
      ;;
    *) echo "unknown app" >&2; return 1 ;;
  esac
}

# One after another: each check may start a Postgres container.
fail=0
for app in "${APPS[@]}"; do
  # A separate shell, because "set -e" is ignored inside a function used as a condition.
  set +e; result=$(set -e; check_app "$app" 2>&1); code=$?; set -e
  if [ $code -eq 0 ]; then printf 'ok    %-14s %s\n' "$app" "$result"
  else printf 'FAIL  %-14s %s\n' "$app" "$result"; fail=1; fi
done
exit $fail
