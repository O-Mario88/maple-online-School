#!/bin/bash
# The two journeys and the families check. Each changes the records, so they start from a fresh copy of a seeded database.
#   JOURNEY_FROM=<seeded database> JOURNEY_DB=<throwaway, "journey" in its name> JOURNEY_ACCOUNTS=<accounts file> run.sh
# The Go API must be running on JOURNEY_DB (JOURNEY_API, default http://127.0.0.1:8189/api/v1/) with the Python
# analytics beside it, AI_MARKING on its stand-in and SQUAD_CHAT_OPEN on.
set -e
case "$JOURNEY_DB" in *journey*) ;; *) echo 'JOURNEY_DB needs "journey" in its name: it is dropped and made again.' >&2; exit 1 ;; esac
[ -n "$JOURNEY_FROM" ] && [ "$JOURNEY_FROM" != "$JOURNEY_DB" ] || { echo 'Set JOURNEY_FROM to the seeded database to copy.' >&2; exit 1; }
here="$(cd "$(dirname "$0")" && pwd)"
dropdb --force --if-exists "$JOURNEY_DB"
createdb "$JOURNEY_DB"
pg_dump -Fc "$JOURNEY_FROM" | pg_restore --no-owner -d "$JOURNEY_DB"
failed=0
for journey in first second families; do python3 "$here/$journey.py" || failed=1; done
exit $failed
