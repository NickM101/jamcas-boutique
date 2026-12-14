import type { Database } from "@jamcas-boutique/db";
import { user } from "@jamcas-boutique/db/schema/auth";
import { branches, userRoles } from "@jamcas-boutique/db/schema/branches";
import { customerProfiles } from "@jamcas-boutique/db/schema/customers";
import { notifications } from "@jamcas-boutique/db/schema/notifications";
import { appointments } from "@jamcas-boutique/db/schema/reservations";
import {
	and,
	asc,
	desc,
	eq,
	gt,
	inArray,
	isNull,
	lt,
	lte,
	notInArray,
	or,
	sql,
} from "drizzle-orm";

import { ServiceError } from "./errors";
import type { Transaction } from "./inventory";
import type { NotificationProvider } from "./notification-provider";

/**
 * Notification inbox, delivery and maintenance (FR-16; N-001..N-004).
 *
 * Writes happen inside the originating business transaction through `notify`
 * (N-003): the inbox row is the guarantee, external delivery is a separate,
 * idempotent dispatch step. Dedupe keys are unique in the database, so a
 * retried operation can never duplicate a notification.
 */

export type NotificationType = (typeof notifications.$inferSelect)["type"];
export type NotificationDeliveryStatus =
	(typeof notifications.$inferSelect)["deliveryStatus"];
export type StaffRole = (typeof userRoles.$inferSelect)["role"];

type QueryExecutor = Database | Transaction;

export type NotificationEntry = {
	recipientUserId: string;
	type: NotificationType;
	title: string;
	body: string;
	entityType?: string | null;
	entityId?: string | null;
	/** Globally unique event key, e.g. `RESERVATION_READY:<id>`. */
	dedupeKey: string;
};

export type ListNotificationsInput = {
	limit: number;
	offset: number;
	unreadOnly?: boolean;
};

export type DispatchOptions = {
	limit?: number;
	maxAttempts?: number;
};

export type DispatchResult = {
	sent: number;
	failed: number;
	skipped: number;
};

export type ReminderOptions = {
	now?: Date;
	windowHours?: number;
};

export type ReminderResult = {
	created: number;
	skipped: number;
};

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

function assertLimit(limit: number, max = 100) {
	if (!Number.isInteger(limit) || limit < 1 || limit > max) {
		throw new ServiceError(
			"BAD_REQUEST",
			`Limit must be an integer between 1 and ${max}`,
		);
	}
}

function assertOffset(offset: number) {
	if (!Number.isInteger(offset) || offset < 0) {
		throw new ServiceError(
			"BAD_REQUEST",
			"Offset must be a non-negative integer",
		);
	}
}

function describeDeliveryError(error: unknown): string {
	if (error instanceof Error && error.message.trim()) {
		return error.message.slice(0, 500);
	}
	return "Unknown delivery error";
}

/**
 * Insert inbox rows for one business event (N-003). Callers pass their own
 * transaction so the notification commits or rolls back with the action.
 * Duplicate dedupe keys are ignored, making retries safe. Returns the number
 * of rows actually inserted.
 */
export async function notify(
	tx: Transaction,
	entries: readonly NotificationEntry[],
): Promise<number> {
	if (entries.length === 0) {
		return 0;
	}

	const inserted = await tx
		.insert(notifications)
		.values(
			entries.map((entry) => ({
				recipientUserId: entry.recipientUserId,
				type: entry.type,
				title: entry.title,
				body: entry.body,
				entityType: entry.entityType ?? null,
				entityId: entry.entityId ?? null,
				dedupeKey: entry.dedupeKey,
			})),
		)
		.onConflictDoNothing({ target: notifications.dedupeKey })
		.returning({ id: notifications.id });

	return inserted.length;
}

/**
 * Staff recipients for a branch notice: every OWNER (global role) plus users
 * holding one of `roles` at that branch. Never leaks a notification to staff
 * of another branch.
 */
export async function branchStaffUserIds(
	executor: QueryExecutor,
	branchId: string,
	roles: readonly StaffRole[],
): Promise<string[]> {
	if (roles.length === 0) {
		return [];
	}

	const rows = await executor
		.select({ userId: userRoles.userId })
		.from(userRoles)
		.where(
			or(
				eq(userRoles.role, "OWNER"),
				and(
					eq(userRoles.branchId, branchId),
					inArray(userRoles.role, [...roles]),
				),
			),
		);

	return [...new Set(rows.map((row) => row.userId))];
}

/** Resolve the Better Auth user behind a customer profile, when it exists. */
export async function customerProfileUserId(
	executor: QueryExecutor,
	customerProfileId: string,
): Promise<string | null> {
	const [profile] = await executor
		.select({ userId: customerProfiles.userId })
		.from(customerProfiles)
		.where(eq(customerProfiles.id, customerProfileId));
	return profile?.userId ?? null;
}

/** The signed-in user's inbox, newest first (N-004). */
export async function listMyNotifications(
	db: Database,
	userId: string,
	input: ListNotificationsInput,
) {
	assertLimit(input.limit);
	assertOffset(input.offset);

	return await db
		.select()
		.from(notifications)
		.where(
			and(
				eq(notifications.recipientUserId, userId),
				input.unreadOnly ? isNull(notifications.readAt) : undefined,
			),
		)
		.orderBy(desc(notifications.createdAt), desc(notifications.id))
		.limit(input.limit)
		.offset(input.offset);
}

/** Unread badge count for the signed-in user (N-004). */
export async function unreadNotificationCount(
	db: Database,
	userId: string,
): Promise<number> {
	const [row] = await db
		.select({ unread: sql<number>`count(*)::int` })
		.from(notifications)
		.where(
			and(
				eq(notifications.recipientUserId, userId),
				isNull(notifications.readAt),
			),
		);
	return row?.unread ?? 0;
}

/**
 * Mark one of the caller's notifications read. A row belonging to somebody
 * else is indistinguishable from a missing row: both are NOT_FOUND.
 */
export async function markNotificationRead(
	db: Database,
	userId: string,
	notificationId: string,
) {
	const [updated] = await db
		.update(notifications)
		.set({ readAt: sql`coalesce(${notifications.readAt}, now())` })
		.where(
			and(
				eq(notifications.id, notificationId),
				eq(notifications.recipientUserId, userId),
			),
		)
		.returning();

	if (!updated) {
		throw new ServiceError("NOT_FOUND", "Notification not found");
	}
	return updated;
}

/** Mark every unread notification of the caller read; returns the count. */
export async function markAllNotificationsRead(
	db: Database,
	userId: string,
): Promise<number> {
	const updated = await db
		.update(notifications)
		.set({ readAt: new Date() })
		.where(
			and(
				eq(notifications.recipientUserId, userId),
				isNull(notifications.readAt),
			),
		)
		.returning({ id: notifications.id });
	return updated.length;
}

/**
 * Deliver pending/failed notifications (N-003).
 *
 * Each row is claimed with `FOR UPDATE SKIP LOCKED` and the lock is held until
 * the provider call finishes, so two concurrent dispatchers can never send the
 * same row twice; the second one skips the locked row. SENT rows are never
 * selected. A failed send records the attempt and error for a later retry,
 * and a row that exhausted `maxAttempts` becomes SKIPPED instead of retrying
 * forever. Each row is attempted at most once per run.
 */
export async function dispatchNotifications(
	db: Database,
	provider: NotificationProvider,
	options: DispatchOptions = {},
): Promise<DispatchResult> {
	const limit = options.limit ?? 100;
	const maxAttempts = options.maxAttempts ?? 5;
	assertLimit(limit, 500);
	if (!Number.isInteger(maxAttempts) || maxAttempts < 1) {
		throw new ServiceError(
			"BAD_REQUEST",
			"maxAttempts must be a positive integer",
		);
	}

	const result: DispatchResult = { sent: 0, failed: 0, skipped: 0 };
	const attempted = new Set<string>();

	for (let processed = 0; processed < limit; processed += 1) {
		const attemptedIds = [...attempted];
		const outcome = await db.transaction(async (tx) => {
			const [candidate] = await tx
				.select({ id: notifications.id })
				.from(notifications)
				.where(
					and(
						inArray(notifications.deliveryStatus, ["PENDING", "FAILED"]),
						attemptedIds.length > 0
							? notInArray(notifications.id, attemptedIds)
							: undefined,
					),
				)
				.orderBy(asc(notifications.createdAt))
				.limit(1)
				.for("update", { skipLocked: true });

			if (!candidate) {
				return null;
			}
			const id = candidate.id;

			const [row] = await tx
				.select({
					id: notifications.id,
					title: notifications.title,
					body: notifications.body,
					deliveryStatus: notifications.deliveryStatus,
					deliveryAttempts: notifications.deliveryAttempts,
					email: user.email,
				})
				.from(notifications)
				.innerJoin(user, eq(user.id, notifications.recipientUserId))
				.where(eq(notifications.id, candidate.id))
				.for("update");

			if (!row || row.deliveryStatus === "SENT") {
				return { id, outcome: "skipped" as const };
			}

			if (row.deliveryAttempts >= maxAttempts) {
				await tx
					.update(notifications)
					.set({ deliveryStatus: "SKIPPED" })
					.where(eq(notifications.id, row.id));
				return { id, outcome: "skipped" as const };
			}

			try {
				await provider.send({
					to: row.email,
					subject: row.title,
					text: row.body,
				});
			} catch (error) {
				await tx
					.update(notifications)
					.set({
						deliveryStatus: "FAILED",
						deliveryAttempts: row.deliveryAttempts + 1,
						deliveryError: describeDeliveryError(error),
					})
					.where(eq(notifications.id, row.id));
				return { id, outcome: "failed" as const };
			}

			await tx
				.update(notifications)
				.set({
					deliveryStatus: "SENT",
					sentAt: new Date(),
					deliveryError: null,
				})
				.where(eq(notifications.id, row.id));
			return { id, outcome: "sent" as const };
		});

		if (outcome === null) {
			break;
		}
		attempted.add(outcome.id);
		result[outcome.outcome] += 1;
	}

	return result;
}

/**
 * Create reminders for SCHEDULED appointments starting inside the window
 * (N-002). The dedupe key is per appointment, so repeated or concurrent runs
 * create at most one reminder.
 */
export async function createAppointmentReminders(
	db: Database,
	options: ReminderOptions = {},
): Promise<ReminderResult> {
	const now = options.now ?? new Date();
	const windowHours = options.windowHours ?? 24;
	if (!Number.isFinite(windowHours) || windowHours <= 0) {
		throw new ServiceError(
			"BAD_REQUEST",
			"Reminder window must be a positive number of hours",
		);
	}

	const until = new Date(now.getTime() + windowHours * HOUR_MS);
	const candidates = await db
		.select({
			id: appointments.id,
			startAt: appointments.startAt,
			userId: customerProfiles.userId,
			branchName: branches.name,
		})
		.from(appointments)
		.innerJoin(
			customerProfiles,
			eq(customerProfiles.id, appointments.customerProfileId),
		)
		.innerJoin(branches, eq(branches.id, appointments.branchId))
		.where(
			and(
				eq(appointments.status, "SCHEDULED"),
				gt(appointments.startAt, now),
				lte(appointments.startAt, until),
			),
		)
		.orderBy(asc(appointments.startAt));

	if (candidates.length === 0) {
		return { created: 0, skipped: 0 };
	}

	const created = await db.transaction(async (tx) => {
		let inserted = 0;
		for (const appointment of candidates) {
			inserted += await notify(tx, [
				{
					recipientUserId: appointment.userId,
					type: "APPOINTMENT_REMINDER",
					title: "Appointment reminder",
					body: `Your fitting appointment at ${appointment.branchName} starts at ${appointment.startAt.toISOString()}.`,
					entityType: "APPOINTMENT",
					entityId: appointment.id,
					dedupeKey: `REMINDER:${appointment.id}`,
				},
			]);
		}
		return inserted;
	});

	return { created, skipped: candidates.length - created };
}

/**
 * Delete notifications older than the retention window (N-004, 180 days by
 * default). Only old rows are touched, so the job is idempotent; returns the
 * number deleted.
 */
export async function cleanupNotifications(
	db: Database,
	options: { retentionDays?: number; now?: Date } = {},
): Promise<number> {
	const retentionDays = options.retentionDays ?? 180;
	if (!Number.isFinite(retentionDays) || retentionDays < 1) {
		throw new ServiceError("BAD_REQUEST", "Retention must be at least one day");
	}

	const cutoff = new Date(
		(options.now ?? new Date()).getTime() - retentionDays * DAY_MS,
	);
	const deleted = await db
		.delete(notifications)
		.where(lt(notifications.createdAt, cutoff))
		.returning({ id: notifications.id });
	return deleted.length;
}
