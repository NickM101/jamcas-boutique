import type { Database } from "@jamcas-boutique/db";

/** A Drizzle transaction, so helpers work inside `db.transaction`. */
export type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

/** Escape LIKE wildcards so a search stays a literal substring. */
export function likePattern(term: string) {
	return `%${term.replace(/[\\%_]/g, (match) => `\\${match}`)}%`;
}

type PgFailure = { code?: string; errno?: string; constraint?: string };

/**
 * Walk the cause chain of a driver error and return the PostgreSQL SQLSTATE and
 * constraint name when present. Drizzle wraps driver errors, so the useful
 * fields are not always on the thrown object itself.
 */
export function pgFailure(error: unknown): PgFailure | undefined {
	let current = error as (PgFailure & { cause?: unknown }) | undefined;
	while (current) {
		if (current.code || current.errno) {
			return current;
		}
		current = current.cause as typeof current;
	}
	return undefined;
}

/** Throw a CONFLICT-style result when the database rejected a unique key. */
export function isUniqueViolation(error: unknown): boolean {
	return (
		pgFailure(error)?.code === "23505" || pgFailure(error)?.errno === "23505"
	);
}

/** Normalise a value for JSONB audit storage (dates become ISO strings). */
export function auditValue(value: unknown): Record<string, unknown> | null {
	if (value === null || value === undefined) {
		return null;
	}
	return JSON.parse(JSON.stringify(value)) as Record<string, unknown>;
}
