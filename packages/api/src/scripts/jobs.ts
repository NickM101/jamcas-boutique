import { readFileSync } from "node:fs";
import { join } from "node:path";

import { createDb } from "@jamcas-boutique/db";

import {
	cleanupEvents,
	cleanupRecommendationRuns,
} from "../services/engagement";
import { getNotificationProvider } from "../services/notification-provider";
import {
	cleanupNotifications,
	createAppointmentReminders,
	dispatchNotifications,
} from "../services/notifications";
import { expireReservations } from "../services/reservations";
import { expireOnlineSales } from "../services/sales";

/**
 * Single maintenance runner (O-001, O-002).
 *
 * Runs every scheduled unit in order and keeps going when one fails, logging a
 * JSON summary per job and exiting non-zero if any failed. Each unit is
 * idempotent and safe to run concurrently with another instance of this script:
 * expiry locks rows, reminders and notifications dedupe by unique keys, and
 * dispatch claims rows with SKIP LOCKED. The individual scripts stay runnable.
 */

export type Job = {
	name: string;
	run: () => Promise<unknown>;
};

export type JobResult = {
	name: string;
	ok: boolean;
	result?: unknown;
	error?: string;
};

export type JobsSummary = {
	results: JobResult[];
	failed: number;
};

function errorMessage(error: unknown): string {
	if (error instanceof Error && error.message.trim()) {
		return error.message.slice(0, 500);
	}
	return "Unknown job error";
}

/**
 * Run jobs sequentially, continuing after a failure. Returns the summary and
 * writes one JSON line per job; exported so a test can inject failing units.
 */
export async function runJobs(
	jobs: readonly Job[],
	log: (line: string) => void = console.log,
): Promise<JobsSummary> {
	const results: JobResult[] = [];

	for (const job of jobs) {
		try {
			const result = await job.run();
			results.push({ name: job.name, ok: true, result });
			log(JSON.stringify({ job: job.name, ok: true, result }));
		} catch (error) {
			const message = errorMessage(error);
			results.push({ name: job.name, ok: false, error: message });
			log(JSON.stringify({ job: job.name, ok: false, error: message }));
		}
	}

	return {
		results,
		failed: results.filter((result) => !result.ok).length,
	};
}

/** Resolve DATABASE_URL from the environment, then the local dev .env files. */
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
		"DATABASE_URL is not set and no local .env file was found for the jobs runner",
	);
}

async function main(): Promise<void> {
	const db = createDb({ DATABASE_URL: resolveDatabaseUrl() });

	try {
		const provider = getNotificationProvider();
		const jobs: Job[] = [
			{
				name: "reservation-expiry",
				run: () => expireReservations(db),
			},
			{
				name: "online-sale-expiry",
				run: () => expireOnlineSales(db),
			},
			{
				name: "appointment-reminders",
				run: () => createAppointmentReminders(db),
			},
			{
				name: "notification-dispatch",
				run: () => dispatchNotifications(db, provider),
			},
			{
				name: "engagement-cleanup",
				run: () => cleanupEvents(db),
			},
			{
				name: "recommendation-run-cleanup",
				run: () => cleanupRecommendationRuns(db),
			},
			{
				name: "notification-cleanup",
				run: () => cleanupNotifications(db),
			},
		];

		const summary = await runJobs(jobs);
		if (summary.failed > 0) {
			process.exitCode = 1;
		}
	} finally {
		await db.$client.close();
	}
}

if (import.meta.main) {
	await main();
}
