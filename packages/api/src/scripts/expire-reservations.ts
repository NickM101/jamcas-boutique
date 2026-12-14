import { readFileSync } from "node:fs";
import { join } from "node:path";

import { createDb } from "@jamcas-boutique/db";

import { expireReservations } from "../services/reservations";

/**
 * Expire reservation stock holds whose expires_at has passed.
 *
 * Intended for a cron/Vercel Cron job (wiring is out of this slice). Safe to
 * run repeatedly: each reservation is locked and re-checked in its own
 * transaction, so a second run releases nothing. Resolves DATABASE_URL from the
 * environment first, then from the local .env files used in development.
 */
function resolveDatabaseUrl(): string {
	if (process.env.DATABASE_URL) {
		return process.env.DATABASE_URL;
	}

	const candidates = [
		join(import.meta.dir, "../../.env"),
		join(import.meta.dir, "../../../db/.env"),
	];
	for (const file of candidates) {
		try {
			const match = readFileSync(file, "utf8").match(/^DATABASE_URL=(.+)$/m);
			if (match?.[1]) {
				return match[1].trim();
			}
		} catch {
			// Try the next candidate.
		}
	}

	throw new Error(
		"DATABASE_URL is not set and no local .env file was found for the expiry job",
	);
}

const db = createDb({ DATABASE_URL: resolveDatabaseUrl() });

try {
	const result = await expireReservations(db);
	console.log(
		`Reservation expiry complete: ${result.expired} expired, ${result.skipped} skipped.`,
	);
} finally {
	await db.$client.close();
}
