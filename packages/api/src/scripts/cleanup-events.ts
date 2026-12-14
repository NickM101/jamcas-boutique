import { readFileSync } from "node:fs";
import { join } from "node:path";

import { createDb } from "@jamcas-boutique/db";

import { cleanupEvents } from "../services/engagement";

/**
 * Delete engagement events older than the 90-day retention window (E-003).
 *
 * Intended for a cron/Vercel Cron job (wiring is out of this slice). Safe to
 * run repeatedly: only rows older than the window are touched, in batches.
 * Resolves DATABASE_URL from the environment first, then from the local .env
 * files used in development.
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
		"DATABASE_URL is not set and no local .env file was found for the cleanup job",
	);
}

const db = createDb({ DATABASE_URL: resolveDatabaseUrl() });

try {
	const deleted = await cleanupEvents(db);
	console.log(`Engagement cleanup complete: ${deleted} events deleted.`);
} finally {
	await db.$client.close();
}
