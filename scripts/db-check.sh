#!/usr/bin/env bash
# Fails when the Drizzle schema has changes that are not captured in a
# committed migration. Run from anywhere: ./scripts/db-check.sh
set -euo pipefail

cd "$(dirname "$0")/../packages/db"

before="$(git status --porcelain -- src/migrations)"
bunx drizzle-kit generate >/dev/null
after="$(git status --porcelain -- src/migrations)"

if [ "$before" != "$after" ]; then
	echo "Schema changed without a committed migration." >&2
	echo "Run 'bun run db:generate', review the SQL, and commit it with the schema change." >&2
	printf '%s\n' "$after" >&2
	exit 1
fi

echo "Migrations are in sync with the schema."
