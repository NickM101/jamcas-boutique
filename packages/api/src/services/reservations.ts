import { randomUUID } from "node:crypto";
import type { Database } from "@jamcas-boutique/db";
import { user } from "@jamcas-boutique/db/schema/auth";
import { branches, branchSettings } from "@jamcas-boutique/db/schema/branches";
import {
	products,
	productVariants,
} from "@jamcas-boutique/db/schema/catalogue";
import { customerProfiles } from "@jamcas-boutique/db/schema/customers";
import { inventory } from "@jamcas-boutique/db/schema/inventory";
import {
	appointments,
	reservationAllocations,
	reservationItems,
	reservationPayments,
	reservationStatusHistory,
	reservations,
} from "@jamcas-boutique/db/schema/reservations";
import {
	garmentUnits,
	reservationAllocationUnits,
} from "@jamcas-boutique/db/schema/units";
import {
	and,
	asc,
	desc,
	eq,
	gt,
	gte,
	inArray,
	isNotNull,
	isNull,
	lt,
	lte,
	sql,
} from "drizzle-orm";
import { recordForProfileBestEffort } from "./engagement";
import { ServiceError } from "./errors";
import type { Transaction } from "./inventory";
import {
	branchStaffUserIds,
	customerProfileUserId,
	type NotificationType,
	notify,
} from "./notifications";
import { getPaymentProvider, type PaymentProvider } from "./payments";
import { lockAvailableUnits, trackingModesByVariant } from "./unit-allocation";

/**
 * Reservations and fitting appointments (FR-07, FR-08; R-001..R-006).
 *
 * Time policy: branch_settings.opening_time/closing_time are local wall-clock
 * times interpreted in branch_settings.timezone. Slots are generated on a grid
 * that starts at opening time and steps by appointment_slot_minutes; each
 * appointment lasts exactly one slot. Instants are stored in timestamptz.
 *
 * Concurrency policy:
 * - booking takes a per-branch advisory lock before counting capacity, so two
 *   overlapping requests cannot both pass the capacity check;
 * - inventory rows are always locked in variant-id order to avoid deadlocks;
 * - allocation release runs under the reservation row lock and only touches
 *   allocations whose released_at is still NULL, so a retry cannot
 *   double-decrement inventory.quantity_reserved.
 */

export type ReservationStatus = (typeof reservations.$inferSelect)["status"];
export type AppointmentStatus = (typeof appointments.$inferSelect)["status"];

export type ReservationItemInput = {
	variantId: string;
	quantity: number;
};

export type CreateReservationInput = {
	customerUserId: string;
	branchId: string;
	startAt: Date;
	items: ReservationItemInput[];
	notes?: string | null;
	fullName?: string | null;
	phone?: string | null;
	/** Request the paid priority fitting slot (PR-001). */
	priority?: boolean;
	/** Payment provider override for tests; defaults to the configured one. */
	provider?: PaymentProvider;
	callbackUrl?: string;
};

export type AvailabilityInput = {
	branchId: string;
	/** Calendar date in the branch timezone, `YYYY-MM-DD`. */
	date: string;
};

export type AvailabilitySlot = {
	startAt: Date;
	endAt: Date;
	remaining: number;
};

export type Availability = {
	branchId: string;
	date: string;
	timezone: string;
	capacity: number;
	/** Priority fitting fee in minor units; 0 means priority is not offered. */
	priorityFeeMinor: number;
	closed: boolean;
	slots: AvailabilitySlot[];
};

export type ListReservationsInput = {
	branchIds: "all" | string[];
	branchId?: string;
	status?: ReservationStatus;
	customerProfileId?: string;
	/** Inclusive appointment start date range, calendar days in Nairobi time. */
	from?: string;
	to?: string;
	limit: number;
	offset: number;
};

export type ReservationTransitionInput = {
	reservationId: string;
	actorUserId: string;
	reason?: string | null;
};

export type OverrideStatusInput = ReservationTransitionInput & {
	toStatus: ReservationStatus;
	reason: string;
};

export type ExpireResult = {
	expired: number;
	skipped: number;
};

export type ConfirmPriorityPaymentInput = {
	/** Reservation reference; also the provider payment reference. */
	reference: string;
	/** Optional provider reference echoed back by the client. */
	providerReference?: string;
	actorUserId?: string | null;
	provider?: PaymentProvider;
};

export type ConfirmPriorityPaymentOutcome =
	"CONFIRMED" | "ALREADY_CONFIRMED" | "PENDING" | "FAILED";

export type ConfirmPriorityPaymentResult = {
	reservation: typeof reservations.$inferSelect;
	payment: typeof reservationPayments.$inferSelect | null;
	outcome: ConfirmPriorityPaymentOutcome;
};

/** Payment instructions returned when a priority booking is created. */
export type PriorityPaymentInstructions = {
	amountMinor: number;
	authorizationUrl: string | null;
	provider: string;
	providerReference: string | null;
	reference: string;
};

/** One held stock line behind a reservation item, with its inventory identity. */
export type ReservationAllocationDetail = {
	id: string;
	reservationItemId: string;
	inventoryId: string;
	branchId: string;
	branchName: string;
	variantId: string;
	sku: string;
	size: string | null;
	colour: string | null;
	quantity: number;
	releasedAt: Date | null;
	/** Physical units behind a serialized hold; released links stay for audit. */
	units: Array<{
		id: string;
		serial: string;
		status: (typeof garmentUnits.$inferSelect)["status"];
		releasedAt: Date | null;
	}>;
};

/* ------------------------------------------------------------------ */
/* Timezone helpers                                                    */
/* ------------------------------------------------------------------ */

type ZonedParts = {
	year: number;
	month: number;
	day: number;
	hour: number;
	minute: number;
	second: number;
	weekday: number;
	date: string;
	time: string;
};

const WEEKDAY_INDEX: Record<string, number> = {
	Sun: 0,
	Mon: 1,
	Tue: 2,
	Wed: 3,
	Thu: 4,
	Fri: 5,
	Sat: 6,
};

const pad = (value: number) => value.toString().padStart(2, "0");

function parseDate(date: string): [number, number, number] {
	const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
	if (!match) {
		throw new ServiceError("BAD_REQUEST", "Date must be YYYY-MM-DD");
	}
	return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function parseTime(time: string): [number, number, number] {
	const match = /^(\d{2}):(\d{2})(?::(\d{2}))?/.exec(time);
	if (!match) {
		throw new ServiceError("BAD_REQUEST", "Time must be HH:MM[:SS]");
	}
	return [Number(match[1]), Number(match[2]), Number(match[3] ?? 0)];
}

/** Wall-clock parts of an instant in `timeZone`. */
function zonedPartsOf(instant: Date, timeZone: string): ZonedParts {
	const formatter = new Intl.DateTimeFormat("en-US", {
		timeZone,
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
		hour: "2-digit",
		minute: "2-digit",
		second: "2-digit",
		hourCycle: "h23",
		weekday: "short",
	});

	const values: Record<string, string> = {};
	for (const part of formatter.formatToParts(instant)) {
		if (part.type !== "literal") {
			values[part.type] = part.value;
		}
	}

	const year = Number(values.year);
	const month = Number(values.month);
	const day = Number(values.day);
	const hour = Number(values.hour);
	const minute = Number(values.minute);
	const second = Number(values.second);

	return {
		year,
		month,
		day,
		hour,
		minute,
		second,
		weekday: WEEKDAY_INDEX[values.weekday ?? "Sun"] ?? 0,
		date: `${year}-${pad(month)}-${pad(day)}`,
		time: `${pad(hour)}:${pad(minute)}`,
	};
}

/** Offset of `timeZone` from UTC at `instant`, in milliseconds. */
function timeZoneOffsetMs(instant: Date, timeZone: string): number {
	const parts = zonedPartsOf(instant, timeZone);
	const asUtc = Date.UTC(
		parts.year,
		parts.month - 1,
		parts.day,
		parts.hour,
		parts.minute,
		parts.second,
	);
	const wholeSecond = instant.getTime() - (instant.getTime() % 1000);
	return asUtc - wholeSecond;
}

/**
 * Convert a local wall-clock date/time in `timeZone` to an instant.
 *
 * Uses the standard two-pass offset settlement so it also behaves around DST
 * transitions. The boutique timezone (Africa/Nairobi) has no DST today.
 */
export function zonedDateTimeToUtc(
	date: string,
	time: string,
	timeZone: string,
): Date {
	const [year, month, day] = parseDate(date);
	const [hour, minute, second] = parseTime(time);
	const naive = Date.UTC(year, month - 1, day, hour, minute, second);

	const firstOffset = timeZoneOffsetMs(new Date(naive), timeZone);
	let instant = naive - firstOffset;
	const secondOffset = timeZoneOffsetMs(new Date(instant), timeZone);
	if (secondOffset !== firstOffset) {
		instant = naive - secondOffset;
	}

	return new Date(instant);
}

/** Weekday (0 = Sunday) of a calendar date, independent of timezone. */
export function weekdayOfDate(date: string): number {
	const [year, month, day] = parseDate(date);
	return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

/**
 * The boutique operates in Chuka, Kenya, so staff calendar filters are
 * interpreted in Nairobi time regardless of the server's local timezone.
 */
export const BOUTIQUE_TIME_ZONE = "Africa/Nairobi";

/** First instant of a calendar day in the boutique timezone. */
function startOfBoutiqueDay(date: string): Date {
	return zonedDateTimeToUtc(date, "00:00", BOUTIQUE_TIME_ZONE);
}

/** The calendar date `days` after `date`, as `YYYY-MM-DD`. */
function shiftDate(date: string, days: number): string {
	const [year, month, day] = parseDate(date);
	const shifted = new Date(Date.UTC(year, month - 1, day + days));
	return `${shifted.getUTCFullYear()}-${pad(shifted.getUTCMonth() + 1)}-${pad(shifted.getUTCDate())}`;
}

type BranchSettingsRow = typeof branchSettings.$inferSelect;

/**
 * Validate that `startAt` is a slot start on the branch grid, inside opening
 * hours, on an open day. Returns the appointment window and local date.
 */
function resolveSlot(settings: BranchSettingsRow, startAt: Date) {
	if (Number.isNaN(startAt.getTime())) {
		throw new ServiceError("BAD_REQUEST", "Invalid appointment time");
	}

	const local = zonedPartsOf(startAt, settings.timezone);
	if (settings.closedWeekdays.includes(local.weekday)) {
		throw new ServiceError("BAD_REQUEST", "Branch is closed on this day");
	}

	const opening = zonedDateTimeToUtc(
		local.date,
		settings.openingTime,
		settings.timezone,
	);
	const closing = zonedDateTimeToUtc(
		local.date,
		settings.closingTime,
		settings.timezone,
	);
	const slotMs = settings.appointmentSlotMinutes * 60_000;
	const endAt = new Date(startAt.getTime() + slotMs);

	if (
		startAt.getTime() < opening.getTime() ||
		endAt.getTime() > closing.getTime()
	) {
		throw new ServiceError(
			"BAD_REQUEST",
			"Appointment is outside opening hours",
		);
	}

	const offset = startAt.getTime() - opening.getTime();
	if (offset % slotMs !== 0) {
		throw new ServiceError(
			"BAD_REQUEST",
			"Appointment must start on a slot boundary",
		);
	}

	return { startAt, endAt, localDate: local.date };
}

/* ------------------------------------------------------------------ */
/* Shared queries                                                      */
/* ------------------------------------------------------------------ */

type QueryExecutor = Database | Transaction;

async function loadBranchSettings(
	executor: QueryExecutor,
	branchId: string,
): Promise<BranchSettingsRow> {
	const [branch] = await executor
		.select({ id: branches.id, active: branches.active })
		.from(branches)
		.where(eq(branches.id, branchId));

	if (!branch) {
		throw new ServiceError("NOT_FOUND", "Branch not found");
	}
	if (!branch.active) {
		throw new ServiceError("BAD_REQUEST", "Branch is inactive");
	}

	const [settings] = await executor
		.select()
		.from(branchSettings)
		.where(eq(branchSettings.branchId, branchId));

	if (!settings) {
		throw new ServiceError("NOT_FOUND", "Branch settings are not configured");
	}
	return settings;
}

function required<K, V>(map: Map<K, V>, key: K, message: string): V {
	const value = map.get(key);
	if (value === undefined) {
		throw new ServiceError("CONFLICT", message);
	}
	return value;
}

async function lockReservation(tx: Transaction, reservationId: string) {
	const [reservation] = await tx
		.select()
		.from(reservations)
		.where(eq(reservations.id, reservationId))
		.for("update");

	if (!reservation) {
		throw new ServiceError("NOT_FOUND", "Reservation not found");
	}
	return reservation;
}

/**
 * Release every still-held allocation of a reservation exactly once.
 * Inventory rows are locked in variant-id order before the projection is
 * decremented. Callers must hold the reservation row lock.
 */
async function releaseAllocations(
	tx: Transaction,
	reservationId: string,
): Promise<number> {
	const rows = await tx
		.select({
			allocationId: reservationAllocations.id,
			quantity: reservationAllocations.quantity,
			inventoryId: reservationAllocations.inventoryId,
			variantId: inventory.variantId,
		})
		.from(reservationAllocations)
		.innerJoin(
			reservationItems,
			eq(reservationItems.id, reservationAllocations.reservationItemId),
		)
		.innerJoin(inventory, eq(inventory.id, reservationAllocations.inventoryId))
		.where(
			and(
				eq(reservationItems.reservationId, reservationId),
				isNull(reservationAllocations.releasedAt),
			),
		)
		.orderBy(asc(inventory.variantId));

	if (rows.length === 0) {
		return 0;
	}

	const inventoryIds = [...new Set(rows.map((row) => row.inventoryId))];
	const locked = await tx
		.select()
		.from(inventory)
		.where(inArray(inventory.id, inventoryIds))
		.orderBy(asc(inventory.variantId))
		.for("update");
	const lockedById = new Map(locked.map((row) => [row.id, row]));

	for (const row of rows) {
		const inventoryRow = required(
			lockedById,
			row.inventoryId,
			"Inventory row for allocation is missing",
		);
		inventoryRow.quantityReserved -= row.quantity;
		await tx
			.update(inventory)
			.set({ quantityReserved: inventoryRow.quantityReserved })
			.where(eq(inventory.id, inventoryRow.id));
	}

	// Give the physical units back to stock and end their reservation links.
	// Only links that are still active are touched, so a retry after a partial
	// release cannot restore a unit twice.
	const allocationIds = rows.map((row) => row.allocationId);
	const unitLinks = await tx
		.select({
			allocationId: reservationAllocationUnits.allocationId,
			unitId: reservationAllocationUnits.garmentUnitId,
		})
		.from(reservationAllocationUnits)
		.where(
			and(
				inArray(reservationAllocationUnits.allocationId, allocationIds),
				isNull(reservationAllocationUnits.releasedAt),
			),
		)
		.orderBy(asc(reservationAllocationUnits.garmentUnitId));

	if (unitLinks.length > 0) {
		const unitIds = unitLinks.map((link) => link.unitId);
		const lockedUnits = await tx
			.select()
			.from(garmentUnits)
			.where(inArray(garmentUnits.id, unitIds))
			.orderBy(asc(garmentUnits.id))
			.for("update");
		const unitById = new Map(lockedUnits.map((unit) => [unit.id, unit]));
		for (const unitId of unitIds) {
			const unit = required(unitById, unitId, "Garment unit is missing");
			if (unit.status !== "RESERVED") {
				throw new ServiceError(
					"CONFLICT",
					`Reserved unit ${unit.serial} is in status ${unit.status}`,
				);
			}
		}
		await tx
			.update(garmentUnits)
			.set({ status: "IN_STOCK" })
			.where(inArray(garmentUnits.id, unitIds));
		await tx
			.update(reservationAllocationUnits)
			.set({ releasedAt: new Date() })
			.where(
				and(
					inArray(reservationAllocationUnits.allocationId, allocationIds),
					isNull(reservationAllocationUnits.releasedAt),
				),
			);
	}

	await tx
		.update(reservationAllocations)
		.set({ releasedAt: new Date() })
		.where(
			inArray(
				reservationAllocations.id,
				rows.map((row) => row.allocationId),
			),
		);

	await tx
		.update(reservationItems)
		.set({ status: "RELEASED" })
		.where(
			and(
				eq(reservationItems.reservationId, reservationId),
				eq(reservationItems.status, "ALLOCATED"),
			),
		);

	return rows.length;
}

function appointmentStatusFor(status: ReservationStatus): AppointmentStatus {
	switch (status) {
		case "COMPLETED":
			return "COMPLETED";
		case "NO_SHOW":
			return "NO_SHOW";
		case "CANCELLED":
		case "EXPIRED":
			return "CANCELLED";
		default:
			return "SCHEDULED";
	}
}

async function recordHistory(
	tx: Transaction,
	input: {
		reservationId: string;
		fromStatus: ReservationStatus | null;
		toStatus: ReservationStatus;
		actorUserId: string | null;
		reason?: string | null;
	},
) {
	await tx.insert(reservationStatusHistory).values({
		reservationId: input.reservationId,
		fromStatus: input.fromStatus,
		toStatus: input.toStatus,
		actorUserId: input.actorUserId,
		reason: input.reason ?? null,
	});
}

const RESERVATION_CUSTOMER_MESSAGES: Partial<
	Record<
		NotificationType,
		{ title: string; body: (reference: string) => string }
	>
> = {
	RESERVATION_READY: {
		title: "Reservation ready",
		body: (reference) =>
			`Your garments for reservation ${reference} are ready. Please come for your fitting.`,
	},
	RESERVATION_CANCELLED: {
		title: "Reservation cancelled",
		body: (reference) => `Reservation ${reference} was cancelled.`,
	},
	RESERVATION_COMPLETED: {
		title: "Reservation completed",
		body: (reference) =>
			`Your fitting for reservation ${reference} is complete.`,
	},
	RESERVATION_EXPIRED: {
		title: "Reservation expired",
		body: (reference) =>
			`The hold for reservation ${reference} expired, so the items were released.`,
	},
	RESERVATION_NO_SHOW: {
		title: "Reservation missed",
		body: (reference) =>
			`We marked reservation ${reference} as a no-show and released the items.`,
	},
};

const RESERVATION_STATUS_NOTIFICATION: Partial<
	Record<ReservationStatus, NotificationType>
> = {
	READY: "RESERVATION_READY",
	COMPLETED: "RESERVATION_COMPLETED",
	CANCELLED: "RESERVATION_CANCELLED",
	EXPIRED: "RESERVATION_EXPIRED",
	NO_SHOW: "RESERVATION_NO_SHOW",
};

/**
 * Inbox notice for the reservation's customer (N-002). Runs inside the caller's
 * transaction, and the dedupe key is the event plus reservation id, so a retry
 * of the same transition never duplicates it.
 */
async function notifyReservationCustomer(
	tx: Transaction,
	reservation: {
		id: string;
		reference: string;
		customerProfileId: string;
	},
	type: NotificationType,
): Promise<void> {
	const message = RESERVATION_CUSTOMER_MESSAGES[type];
	if (!message) {
		return;
	}
	const userId = await customerProfileUserId(tx, reservation.customerProfileId);
	if (!userId) {
		return;
	}
	await notify(tx, [
		{
			recipientUserId: userId,
			type,
			title: message.title,
			body: message.body(reservation.reference),
			entityType: "RESERVATION",
			entityId: reservation.id,
			dedupeKey: `${type}:${reservation.id}`,
		},
	]);
}

async function notifyReservationStaff(
	tx: Transaction,
	input: {
		branchId: string;
		reservationId: string;
		reference: string;
		startAt: Date;
	},
): Promise<void> {
	const staffIds = await branchStaffUserIds(tx, input.branchId, [
		"OWNER",
		"MANAGER",
		"SALES",
	]);
	await notify(
		tx,
		staffIds.map((userId) => ({
			recipientUserId: userId,
			type: "STAFF_NEW_RESERVATION" as const,
			title: "New reservation",
			body: `Reservation ${input.reference} was booked for ${input.startAt.toISOString()}.`,
			entityType: "RESERVATION",
			entityId: input.reservationId,
			dedupeKey: `STAFF_NEW_RESERVATION:${input.reservationId}:${userId}`,
		})),
	);
}

/* ------------------------------------------------------------------ */
/* Availability                                                        */
/* ------------------------------------------------------------------ */

/** Fitting slots for one branch and calendar date, with remaining capacity. */
export async function getAvailability(
	db: Database,
	input: AvailabilityInput,
): Promise<Availability> {
	const [branch] = await db
		.select({ id: branches.id, active: branches.active })
		.from(branches)
		.where(eq(branches.id, input.branchId));

	if (!branch?.active) {
		throw new ServiceError("NOT_FOUND", "Branch not found or inactive");
	}

	const [settings] = await db
		.select()
		.from(branchSettings)
		.where(eq(branchSettings.branchId, input.branchId));

	if (!settings) {
		throw new ServiceError("NOT_FOUND", "Branch settings are not configured");
	}

	const base = {
		branchId: input.branchId,
		date: input.date,
		timezone: settings.timezone,
		capacity: settings.fittingCapacity,
		priorityFeeMinor: settings.priorityFeeMinor,
	};

	if (settings.closedWeekdays.includes(weekdayOfDate(input.date))) {
		return { ...base, closed: true, slots: [] };
	}

	const opening = zonedDateTimeToUtc(
		input.date,
		settings.openingTime,
		settings.timezone,
	);
	const closing = zonedDateTimeToUtc(
		input.date,
		settings.closingTime,
		settings.timezone,
	);
	const slotMs = settings.appointmentSlotMinutes * 60_000;

	const booked = await db
		.select({ startAt: appointments.startAt, endAt: appointments.endAt })
		.from(appointments)
		.where(
			and(
				eq(appointments.branchId, input.branchId),
				eq(appointments.status, "SCHEDULED"),
				lt(appointments.startAt, closing),
				gt(appointments.endAt, opening),
			),
		);

	const slots: AvailabilitySlot[] = [];
	const now = Date.now();
	for (
		let start = opening.getTime();
		start + slotMs <= closing.getTime();
		start += slotMs
	) {
		// A slot that has already started cannot be booked; this also empties
		// past dates without a separate branch.
		if (start <= now) {
			continue;
		}
		const startAt = new Date(start);
		const endAt = new Date(start + slotMs);
		const used = booked.filter(
			(appointment) =>
				appointment.startAt.getTime() < endAt.getTime() &&
				appointment.endAt.getTime() > startAt.getTime(),
		).length;
		slots.push({
			startAt,
			endAt,
			remaining: Math.max(0, settings.fittingCapacity - used),
		});
	}

	return { ...base, closed: false, slots };
}

/* ------------------------------------------------------------------ */
/* Create                                                              */
/* ------------------------------------------------------------------ */

function reservationReference(localDate: string) {
	const date = localDate.replaceAll("-", "");
	return `RSV-${date}-${randomUUID().slice(0, 8).toUpperCase()}`;
}

/**
 * Create a reservation and hold its stock atomically.
 *
 * Order inside the transaction: branch advisory lock -> capacity count ->
 * inventory row locks (variant-id order) -> reserved projection -> customer
 * profile -> appointment/reservation/items/allocations/history.
 */
export async function createReservation(
	db: Database,
	input: CreateReservationInput,
) {
	if (input.items.length === 0) {
		throw new ServiceError(
			"BAD_REQUEST",
			"A reservation needs at least one item",
		);
	}

	if (
		input.items.some(
			(item) => !Number.isInteger(item.quantity) || item.quantity <= 0,
		)
	) {
		throw new ServiceError(
			"BAD_REQUEST",
			"Reservation item quantities must be positive integers",
		);
	}

	const variantIds = input.items.map((item) => item.variantId);
	if (new Set(variantIds).size !== variantIds.length) {
		throw new ServiceError(
			"BAD_REQUEST",
			"Each variant may appear only once per reservation",
		);
	}

	const items = [...input.items].sort((a, b) =>
		a.variantId.localeCompare(b.variantId),
	);

	const provider = input.provider ?? getPaymentProvider();
	const created = await db.transaction(async (tx) => {
		const settings = await loadBranchSettings(tx, input.branchId);
		const slot = resolveSlot(settings, input.startAt);
		const wantsPriority =
			input.priority === true && settings.priorityFeeMinor > 0;

		// Serialise capacity checks for this branch. The lock is released at
		// commit/rollback, so the count below cannot race another booking.
		await tx.execute(
			sql`select pg_advisory_xact_lock(hashtext('reservation'), hashtext(${input.branchId}))`,
		);

		const [capacityRow] = await tx
			.select({ overlapping: sql<number>`count(*)::int` })
			.from(appointments)
			.where(
				and(
					eq(appointments.branchId, input.branchId),
					eq(appointments.status, "SCHEDULED"),
					lt(appointments.startAt, slot.endAt),
					gt(appointments.endAt, slot.startAt),
				),
			);

		// A priority booking may take the single extra fitting beyond normal
		// capacity (PR-001). The advisory lock makes this check race-free, and
		// the condition `overlapping > capacity` caps the total at capacity + 1.
		const overlapping = capacityRow?.overlapping ?? 0;
		const beyondCapacity = wantsPriority
			? overlapping > settings.fittingCapacity
			: overlapping >= settings.fittingCapacity;
		if (beyondCapacity) {
			throw new ServiceError(
				"CONFLICT",
				"No fitting capacity is left for this slot",
			);
		}

		const lockedRows = await tx
			.select()
			.from(inventory)
			.where(
				and(
					eq(inventory.branchId, input.branchId),
					inArray(
						inventory.variantId,
						items.map((item) => item.variantId),
					),
				),
			)
			.orderBy(asc(inventory.variantId))
			.for("update");
		const inventoryByVariant = new Map(
			lockedRows.map((row) => [row.variantId, row]),
		);
		const trackingModes = await trackingModesByVariant(
			tx,
			items.map((item) => item.variantId),
		);

		const lines: Array<{
			item: ReservationItemInput;
			row: (typeof lockedRows)[number];
			units: Array<typeof garmentUnits.$inferSelect>;
		}> = [];
		for (const item of items) {
			const row = required(
				inventoryByVariant,
				item.variantId,
				`No inventory for variant ${item.variantId} at this branch`,
			);
			if (row.quantityOnHand - row.quantityReserved < item.quantity) {
				throw new ServiceError(
					"CONFLICT",
					`Insufficient available stock for variant ${item.variantId}`,
				);
			}
			// Serialized variants are limited by the physical IN_STOCK units,
			// not only by the projection; the units are locked here so a
			// concurrent reservation or sale cannot take the same garment.
			const units =
				trackingModes.get(item.variantId) === "SERIALIZED"
					? await lockAvailableUnits(tx, {
							variantId: item.variantId,
							branchId: input.branchId,
							quantity: item.quantity,
							label: "in-stock units to reserve",
						})
					: [];
			lines.push({ item, row, units });
		}

		for (const line of lines) {
			await tx
				.update(inventory)
				.set({
					quantityReserved: line.row.quantityReserved + line.item.quantity,
				})
				.where(eq(inventory.id, line.row.id));
		}

		for (const line of lines) {
			if (line.units.length > 0) {
				await tx
					.update(garmentUnits)
					.set({ status: "RESERVED" })
					.where(
						inArray(
							garmentUnits.id,
							line.units.map((unit) => unit.id),
						),
					);
			}
		}

		const [profile] = await tx
			.insert(customerProfiles)
			.values({
				userId: input.customerUserId,
				fullName: input.fullName ?? null,
				phone: input.phone ?? null,
			})
			.onConflictDoUpdate({
				target: customerProfiles.userId,
				set: {
					...(input.fullName ? { fullName: input.fullName } : {}),
					...(input.phone ? { phone: input.phone } : {}),
					updatedAt: new Date(),
				},
			})
			.returning();
		if (!profile) {
			throw new ServiceError(
				"CONFLICT",
				"Customer profile could not be stored",
			);
		}

		const [appointment] = await tx
			.insert(appointments)
			.values({
				branchId: input.branchId,
				customerProfileId: profile.id,
				startAt: slot.startAt,
				endAt: slot.endAt,
				status: "SCHEDULED",
			})
			.returning();
		if (!appointment) {
			throw new ServiceError("CONFLICT", "Appointment could not be created");
		}

		// A priority booking stays PENDING until its fee is paid, regardless of
		// the branch confirmation workflow (PR-001).
		const status: ReservationStatus =
			wantsPriority || settings.requiresReservationConfirmation
				? "PENDING"
				: "CONFIRMED";
		// R-003: a hold lasts until appointment end + grace, but an unconfirmed
		// (PENDING) reservation expires sooner: creation + pending_expiry_hours.
		const holdExpiresAt = new Date(
			slot.endAt.getTime() + settings.holdGraceMinutes * 60_000,
		);
		const pendingExpiresAt = new Date(
			Date.now() + settings.pendingExpiryHours * 3_600_000,
		);
		const expiresAt =
			status === "PENDING"
				? new Date(
						Math.min(holdExpiresAt.getTime(), pendingExpiresAt.getTime()),
					)
				: holdExpiresAt;

		const [reservation] = await tx
			.insert(reservations)
			.values({
				reference: reservationReference(slot.localDate),
				appointmentId: appointment.id,
				customerProfileId: profile.id,
				status,
				expiresAt,
				notes: input.notes ?? null,
				createdByUserId: input.customerUserId,
				priorityFeeStatus: wantsPriority ? "PENDING" : "NONE",
				priorityFeeMinor: wantsPriority ? settings.priorityFeeMinor : 0,
			})
			.returning();
		if (!reservation) {
			throw new ServiceError("CONFLICT", "Reservation could not be created");
		}

		let priorityPayment: typeof reservationPayments.$inferSelect | null = null;
		if (wantsPriority) {
			const [insertedPayment] = await tx
				.insert(reservationPayments)
				.values({
					reservationId: reservation.id,
					amountMinor: settings.priorityFeeMinor,
					provider: provider.name,
					idempotencyKey: `PRIORITY_FEE:${reservation.id}`,
				})
				.returning();
			priorityPayment = insertedPayment ?? null;
			if (!priorityPayment) {
				throw new ServiceError(
					"CONFLICT",
					"Priority payment could not be created",
				);
			}
		}

		const itemRows = await tx
			.insert(reservationItems)
			.values(
				lines.map((line) => ({
					reservationId: reservation.id,
					variantId: line.item.variantId,
					quantity: line.item.quantity,
				})),
			)
			.returning();
		const itemByVariant = new Map(itemRows.map((row) => [row.variantId, row]));

		const allocationRows = await tx
			.insert(reservationAllocations)
			.values(
				lines.map((line) => {
					const itemRow = required(
						itemByVariant,
						line.item.variantId,
						"Reservation item could not be stored",
					);
					return {
						reservationItemId: itemRow.id,
						inventoryId: line.row.id,
						quantity: line.item.quantity,
					};
				}),
			)
			.returning();
		const allocationByItem = new Map(
			allocationRows.map((allocation) => [
				allocation.reservationItemId,
				allocation,
			]),
		);
		const unitLinks = lines.flatMap((line) => {
			if (line.units.length === 0) {
				return [];
			}
			const itemRow = required(
				itemByVariant,
				line.item.variantId,
				"Reservation item could not be stored",
			);
			const allocation = required(
				allocationByItem,
				itemRow.id,
				"Reservation allocation could not be stored",
			);
			return line.units.map((unit) => ({
				allocationId: allocation.id,
				garmentUnitId: unit.id,
			}));
		});
		if (unitLinks.length > 0) {
			await tx.insert(reservationAllocationUnits).values(unitLinks);
		}

		await recordHistory(tx, {
			reservationId: reservation.id,
			fromStatus: null,
			toStatus: status,
			actorUserId: input.customerUserId,
			reason: "Reservation created",
		});

		await notify(tx, [
			{
				recipientUserId: profile.userId,
				type: "RESERVATION_CONFIRMED",
				title:
					status === "CONFIRMED"
						? "Reservation confirmed"
						: "Reservation received",
				body:
					status === "CONFIRMED"
						? `Your reservation ${reservation.reference} is confirmed for ${slot.startAt.toISOString()}.`
						: `Your reservation ${reservation.reference} is awaiting confirmation.`,
				entityType: "RESERVATION",
				entityId: reservation.id,
				dedupeKey: `RESERVATION_CONFIRMED:${reservation.id}`,
			},
		]);
		await notifyReservationStaff(tx, {
			branchId: input.branchId,
			reservationId: reservation.id,
			reference: reservation.reference,
			startAt: slot.startAt,
		});

		return {
			...reservation,
			appointment,
			customerProfile: profile,
			items: itemRows,
			priorityPayment,
		};
	});

	// The provider is called after the booking transaction commits, mirroring
	// online checkout: a provider outage must not roll back a held slot. The
	// reservation stays PENDING and expires if the fee is never paid.
	let priorityInstructions: PriorityPaymentInstructions | null = null;
	if (created.priorityPayment) {
		const [account] = await db
			.select({ email: user.email })
			.from(user)
			.where(eq(user.id, input.customerUserId));
		try {
			const initialization = await provider.initialize({
				email: account?.email ?? "",
				amountMinor: created.priorityPayment.amountMinor,
				currency: "KES",
				reference: created.reference,
				callbackUrl: input.callbackUrl,
			});
			const [updatedPayment] = await db
				.update(reservationPayments)
				.set({ providerReference: initialization.providerReference })
				.where(eq(reservationPayments.id, created.priorityPayment.id))
				.returning();
			priorityInstructions = {
				amountMinor: created.priorityPayment.amountMinor,
				authorizationUrl: initialization.authorizationUrl,
				provider: provider.name,
				providerReference:
					updatedPayment?.providerReference ?? initialization.providerReference,
				reference: created.reference,
			};
		} catch {
			// Leave the payment PENDING without a provider reference; staff can
			// retry the charge from the reference shown in the reservation.
			priorityInstructions = {
				amountMinor: created.priorityPayment.amountMinor,
				authorizationUrl: null,
				provider: provider.name,
				providerReference: null,
				reference: created.reference,
			};
		}
	}

	// Best effort (E-002): never fail a booked reservation over analytics.
	await recordForProfileBestEffort(db, {
		customerProfileId: created.customerProfile.id,
		eventType: "RESERVATION_CREATED",
	});
	return { ...created, priorityInstructions };
}

/* ------------------------------------------------------------------ */
/* Reads                                                               */
/* ------------------------------------------------------------------ */

async function loadItemsByReservation(
	db: QueryExecutor,
	reservationIds: string[],
) {
	if (reservationIds.length === 0) {
		return new Map<
			string,
			Array<
				typeof reservationItems.$inferSelect & {
					sku: string;
					size: string | null;
					colour: string | null;
					productName: string;
					styleNumber: string;
					slug: string;
				}
			>
		>();
	}

	const rows = await db
		.select({
			item: reservationItems,
			sku: productVariants.sku,
			size: productVariants.size,
			colour: productVariants.colour,
			productName: products.name,
			styleNumber: products.styleNumber,
			slug: products.slug,
		})
		.from(reservationItems)
		.innerJoin(
			productVariants,
			eq(productVariants.id, reservationItems.variantId),
		)
		.innerJoin(products, eq(products.id, productVariants.productId))
		.where(inArray(reservationItems.reservationId, reservationIds))
		.orderBy(productVariants.sku);

	const grouped = new Map<
		string,
		Array<
			typeof reservationItems.$inferSelect & {
				sku: string;
				size: string | null;
				colour: string | null;
				productName: string;
				styleNumber: string;
				slug: string;
			}
		>
	>();
	for (const row of rows) {
		const list = grouped.get(row.item.reservationId) ?? [];
		list.push({
			...row.item,
			sku: row.sku,
			size: row.size,
			colour: row.colour,
			productName: row.productName,
			styleNumber: row.styleNumber,
			slug: row.slug,
		});
		grouped.set(row.item.reservationId, list);
	}
	return grouped;
}

/** List reservations visible to a branch scope or one customer profile. */
export async function listReservations(
	db: Database,
	input: ListReservationsInput,
) {
	if (input.from && input.to && input.from > input.to) {
		throw new ServiceError(
			"BAD_REQUEST",
			"The start date must be on or before the end date",
		);
	}

	const conditions = [];

	if (input.customerProfileId) {
		conditions.push(
			eq(reservations.customerProfileId, input.customerProfileId),
		);
	}

	if (input.branchId) {
		conditions.push(eq(appointments.branchId, input.branchId));
	} else if (input.branchIds !== "all") {
		if (input.branchIds.length === 0) {
			return [];
		}
		conditions.push(inArray(appointments.branchId, input.branchIds));
	}

	if (input.status) {
		conditions.push(eq(reservations.status, input.status));
	}

	// Date range on the appointment start, interpreted as Nairobi calendar
	// days: `from` is inclusive from 00:00, `to` is inclusive through 23:59.
	if (input.from) {
		conditions.push(gte(appointments.startAt, startOfBoutiqueDay(input.from)));
	}
	if (input.to) {
		conditions.push(
			lt(appointments.startAt, startOfBoutiqueDay(shiftDate(input.to, 1))),
		);
	}

	const rows = await db
		.select({
			reservation: reservations,
			appointment: appointments,
			branch: { id: branches.id, name: branches.name },
			customer: {
				id: customerProfiles.id,
				userId: customerProfiles.userId,
				fullName: customerProfiles.fullName,
				phone: customerProfiles.phone,
			},
		})
		.from(reservations)
		.innerJoin(appointments, eq(appointments.id, reservations.appointmentId))
		.innerJoin(branches, eq(branches.id, appointments.branchId))
		.innerJoin(
			customerProfiles,
			eq(customerProfiles.id, reservations.customerProfileId),
		)
		.where(conditions.length === 0 ? undefined : and(...conditions))
		.orderBy(desc(appointments.startAt))
		.limit(input.limit)
		.offset(input.offset);

	const itemsByReservation = await loadItemsByReservation(
		db,
		rows.map((row) => row.reservation.id),
	);

	return rows.map((row) => ({
		...row.reservation,
		appointment: row.appointment,
		branch: row.branch,
		customerProfile: row.customer,
		items: itemsByReservation.get(row.reservation.id) ?? [],
	}));
}

/** Reservations belonging to the signed-in customer (empty without a profile). */
export async function listCustomerReservations(
	db: Database,
	userId: string,
	options: { limit: number; offset: number } = { limit: 50, offset: 0 },
) {
	const [profile] = await db
		.select({ id: customerProfiles.id })
		.from(customerProfiles)
		.where(eq(customerProfiles.userId, userId));

	if (!profile) {
		return [];
	}

	return listReservations(db, {
		customerProfileId: profile.id,
		branchIds: "all",
		limit: options.limit,
		offset: options.offset,
	});
}

/**
 * Allocations of one reservation with the inventory row identity behind each
 * hold. Released allocations stay in the result (releasedAt is set), so staff
 * can audit where stock came from and when it was freed.
 */
async function loadAllocations(
	db: QueryExecutor,
	reservationId: string,
): Promise<ReservationAllocationDetail[]> {
	const rows = await db
		.select({
			allocation: reservationAllocations,
			branchId: branches.id,
			branchName: branches.name,
			variantId: inventory.variantId,
			sku: productVariants.sku,
			size: productVariants.size,
			colour: productVariants.colour,
		})
		.from(reservationAllocations)
		.innerJoin(
			reservationItems,
			eq(reservationItems.id, reservationAllocations.reservationItemId),
		)
		.innerJoin(inventory, eq(inventory.id, reservationAllocations.inventoryId))
		.innerJoin(branches, eq(branches.id, inventory.branchId))
		.innerJoin(productVariants, eq(productVariants.id, inventory.variantId))
		.where(eq(reservationItems.reservationId, reservationId))
		.orderBy(asc(branches.name), asc(productVariants.sku));

	const allocationIds = rows.map((row) => row.allocation.id);
	const unitRows =
		allocationIds.length === 0
			? []
			: await db
					.select({
						allocationId: reservationAllocationUnits.allocationId,
						unit: garmentUnits,
						releasedAt: reservationAllocationUnits.releasedAt,
					})
					.from(reservationAllocationUnits)
					.innerJoin(
						garmentUnits,
						eq(garmentUnits.id, reservationAllocationUnits.garmentUnitId),
					)
					.where(
						inArray(reservationAllocationUnits.allocationId, allocationIds),
					)
					.orderBy(asc(garmentUnits.serial));
	const unitsByAllocation = Map.groupBy(unitRows, (row) => row.allocationId);

	return rows.map((row) => ({
		id: row.allocation.id,
		reservationItemId: row.allocation.reservationItemId,
		inventoryId: row.allocation.inventoryId,
		branchId: row.branchId,
		branchName: row.branchName,
		variantId: row.variantId,
		sku: row.sku,
		size: row.size,
		colour: row.colour,
		quantity: row.allocation.quantity,
		releasedAt: row.allocation.releasedAt,
		units: (unitsByAllocation.get(row.allocation.id) ?? []).map((entry) => ({
			id: entry.unit.id,
			serial: entry.unit.serial,
			status: entry.unit.status,
			releasedAt: entry.releasedAt,
		})),
	}));
}

/** Full reservation detail including append-only status history. */
export async function getReservationDetail(
	db: Database,
	reservationId: string,
) {
	const [row] = await db
		.select({
			reservation: reservations,
			appointment: appointments,
			branch: { id: branches.id, name: branches.name },
			customer: {
				id: customerProfiles.id,
				userId: customerProfiles.userId,
				fullName: customerProfiles.fullName,
				phone: customerProfiles.phone,
			},
		})
		.from(reservations)
		.innerJoin(appointments, eq(appointments.id, reservations.appointmentId))
		.innerJoin(branches, eq(branches.id, appointments.branchId))
		.innerJoin(
			customerProfiles,
			eq(customerProfiles.id, reservations.customerProfileId),
		)
		.where(eq(reservations.id, reservationId));

	if (!row) {
		throw new ServiceError("NOT_FOUND", "Reservation not found");
	}

	const itemsByReservation = await loadItemsByReservation(db, [reservationId]);
	const allocations = await loadAllocations(db, reservationId);
	const history = await db
		.select()
		.from(reservationStatusHistory)
		.where(eq(reservationStatusHistory.reservationId, reservationId))
		.orderBy(asc(reservationStatusHistory.createdAt));

	return {
		...row.reservation,
		appointment: row.appointment,
		branch: row.branch,
		customerProfile: row.customer,
		items: itemsByReservation.get(reservationId) ?? [],
		allocations,
		history,
	};
}

/** Reservation detail looked up by its customer-facing reference. */
export async function getReservationDetailByReference(
	db: Database,
	reference: string,
) {
	const [row] = await db
		.select({ id: reservations.id })
		.from(reservations)
		.where(eq(reservations.reference, reference));
	if (!row) {
		throw new ServiceError("NOT_FOUND", "Reservation not found");
	}
	return await getReservationDetail(db, row.id);
}

/* ------------------------------------------------------------------ */
/* Lifecycle                                                           */
/* ------------------------------------------------------------------ */

const ACTIVE_STATUSES: ReservationStatus[] = ["PENDING", "CONFIRMED", "READY"];

/**
 * Cancel a reservation and release its stock.
 *
 * Cancelling an already-cancelled reservation is a documented no-op that
 * returns the current row (`alreadyCancelled: true`) without touching
 * inventory or appending history. Other terminal states are a CONFLICT.
 */
export async function cancelReservation(
	db: Database,
	input: ReservationTransitionInput,
) {
	return await db.transaction(async (tx) => {
		const reservation = await lockReservation(tx, input.reservationId);

		if (reservation.status === "CANCELLED") {
			return { ...reservation, released: 0, alreadyCancelled: true };
		}
		if (!ACTIVE_STATUSES.includes(reservation.status)) {
			throw new ServiceError(
				"CONFLICT",
				`Cannot cancel a reservation in status ${reservation.status}`,
			);
		}

		const released = await releaseAllocations(tx, reservation.id);

		const now = new Date();
		const [appointment] = await tx
			.select()
			.from(appointments)
			.where(eq(appointments.id, reservation.appointmentId));
		const [priorityPayment] = await tx
			.select()
			.from(reservationPayments)
			.where(eq(reservationPayments.reservationId, reservation.id))
			.orderBy(desc(reservationPayments.createdAt))
			.limit(1)
			.for("update");

		let priorityFeeStatus = reservation.priorityFeeStatus;
		let priorityFeeMinor = reservation.priorityFeeMinor;

		if (reservation.priorityFeeStatus === "PAID" && priorityPayment) {
			const refundable =
				appointment !== undefined &&
				appointment.startAt.getTime() - now.getTime() >= 24 * 3_600_000;
			if (refundable) {
				// Provider refunds are not automated; staff reconcile the
				// placeholder reference against the provider dashboard.
				await tx
					.update(reservationPayments)
					.set({
						status: "REFUNDED",
						refundedAt: now,
						refundReference:
							priorityPayment.refundReference ??
							`REFUND-PENDING:${priorityPayment.id}`,
					})
					.where(eq(reservationPayments.id, priorityPayment.id));
				priorityFeeStatus = "REFUNDED";
			} else {
				// Late cancellation: the fee is kept but stays creditable at the
				// fitting sale, so the payment itself remains SUCCEEDED.
				priorityFeeStatus = "FORFEITED";
			}
		} else if (reservation.priorityFeeStatus === "PENDING" && priorityPayment) {
			await tx
				.update(reservationPayments)
				.set({ status: "FAILED" })
				.where(eq(reservationPayments.id, priorityPayment.id));
			priorityFeeStatus = "NONE";
			priorityFeeMinor = 0;
		}

		await tx
			.update(reservations)
			.set({ status: "CANCELLED", priorityFeeStatus, priorityFeeMinor })
			.where(eq(reservations.id, reservation.id));
		await tx
			.update(appointments)
			.set({ status: "CANCELLED" })
			.where(eq(appointments.id, reservation.appointmentId));
		await recordHistory(tx, {
			reservationId: reservation.id,
			fromStatus: reservation.status,
			toStatus: "CANCELLED",
			actorUserId: input.actorUserId,
			reason: input.reason ?? "Reservation cancelled",
		});
		await notifyReservationCustomer(tx, reservation, "RESERVATION_CANCELLED");

		return {
			...reservation,
			status: "CANCELLED" as const,
			priorityFeeStatus,
			priorityFeeMinor,
			released,
			alreadyCancelled: false,
		};
	});
}

/**
 * Confirm a priority fee payment and confirm the reservation exactly once
 * (PR-002). The provider is verified before the transaction; the reservation
 * and payment rows are then locked and re-checked, so a repeated callback
 * returns ALREADY_CONFIRMED without appending history or moving stock.
 */
export async function confirmPriorityPayment(
	db: Database,
	input: ConfirmPriorityPaymentInput,
): Promise<ConfirmPriorityPaymentResult> {
	const [initial] = await db
		.select()
		.from(reservations)
		.where(eq(reservations.reference, input.reference));
	if (!initial) {
		throw new ServiceError("NOT_FOUND", "Reservation not found");
	}

	const [initialPayment] = await db
		.select()
		.from(reservationPayments)
		.where(eq(reservationPayments.reservationId, initial.id))
		.orderBy(desc(reservationPayments.createdAt))
		.limit(1);

	if (initial.priorityFeeStatus === "PAID") {
		return {
			reservation: initial,
			payment: initialPayment ?? null,
			outcome: "ALREADY_CONFIRMED",
		};
	}
	if (initial.priorityFeeStatus !== "PENDING" || !initialPayment) {
		throw new ServiceError(
			"CONFLICT",
			"Reservation has no pending priority fee",
		);
	}
	if (
		initialPayment.status !== "PENDING" &&
		initialPayment.status !== "SUCCEEDED"
	) {
		throw new ServiceError(
			"CONFLICT",
			`Priority payment is already ${initialPayment.status}`,
		);
	}

	if (
		input.providerReference &&
		initialPayment.providerReference &&
		input.providerReference !== initialPayment.providerReference
	) {
		throw new ServiceError(
			"CONFLICT",
			"Payment reference does not match this reservation",
		);
	}

	const provider = input.provider ?? getPaymentProvider();
	const verification = await provider.verify(input.reference);
	if (verification.status === "FAILED") {
		return {
			reservation: initial,
			payment: initialPayment,
			outcome: "FAILED",
		};
	}
	if (verification.status !== "SUCCEEDED") {
		return {
			reservation: initial,
			payment: initialPayment,
			outcome: "PENDING",
		};
	}
	if (verification.amountMinor !== initialPayment.amountMinor) {
		throw new ServiceError(
			"CONFLICT",
			"Payment amount does not match the priority fee",
		);
	}

	const providerReference =
		input.providerReference ??
		verification.providerReference ??
		initialPayment.providerReference;

	return await db.transaction(async (tx) => {
		const [reservation] = await tx
			.select()
			.from(reservations)
			.where(eq(reservations.id, initial.id))
			.for("update");
		if (!reservation) {
			throw new ServiceError("NOT_FOUND", "Reservation not found");
		}
		const [payment] = await tx
			.select()
			.from(reservationPayments)
			.where(eq(reservationPayments.id, initialPayment.id))
			.for("update");
		if (!payment) {
			throw new ServiceError("NOT_FOUND", "Priority payment not found");
		}

		if (reservation.priorityFeeStatus === "PAID") {
			return {
				reservation,
				payment,
				outcome: "ALREADY_CONFIRMED" as const,
			};
		}
		if (
			reservation.priorityFeeStatus !== "PENDING" ||
			payment.status !== "PENDING"
		) {
			throw new ServiceError(
				"CONFLICT",
				"Priority payment is no longer pending",
			);
		}
		if (!ACTIVE_STATUSES.includes(reservation.status)) {
			throw new ServiceError(
				"CONFLICT",
				`Cannot confirm a reservation in status ${reservation.status}`,
			);
		}

		const now = new Date();
		const [updatedPayment] = await tx
			.update(reservationPayments)
			.set({
				status: "SUCCEEDED",
				paidAt: now,
				providerReference: providerReference ?? payment.providerReference,
			})
			.where(eq(reservationPayments.id, payment.id))
			.returning();
		const [updated] = await tx
			.update(reservations)
			.set({ status: "CONFIRMED", priorityFeeStatus: "PAID" })
			.where(eq(reservations.id, reservation.id))
			.returning();

		await recordHistory(tx, {
			reservationId: reservation.id,
			fromStatus: reservation.status,
			toStatus: "CONFIRMED",
			actorUserId: input.actorUserId ?? null,
			reason: "Priority fitting fee paid",
		});

		const customerUserId = await customerProfileUserId(
			tx,
			reservation.customerProfileId,
		);
		if (customerUserId) {
			await notify(tx, [
				{
					recipientUserId: customerUserId,
					type: "RESERVATION_CONFIRMED",
					title: "Priority fitting confirmed",
					body: `We received your priority fee for reservation ${reservation.reference}. Your fitting is confirmed.`,
					entityType: "RESERVATION",
					entityId: reservation.id,
					dedupeKey: `PRIORITY_FEE_PAID:${reservation.id}`,
				},
			]);
		}

		return {
			reservation: updated ?? reservation,
			payment: updatedPayment ?? payment,
			outcome: "CONFIRMED" as const,
		};
	});
}

async function transition(
	db: Database,
	input: ReservationTransitionInput,
	options: {
		from: ReservationStatus[];
		to: ReservationStatus;
		release: boolean;
		defaultReason: string;
	},
) {
	return await db.transaction(async (tx) => {
		const reservation = await lockReservation(tx, input.reservationId);

		if (!options.from.includes(reservation.status)) {
			throw new ServiceError(
				"CONFLICT",
				`Cannot move a reservation from ${reservation.status} to ${options.to}`,
			);
		}

		const released = options.release
			? await releaseAllocations(tx, reservation.id)
			: 0;

		await tx
			.update(reservations)
			.set({ status: options.to })
			.where(eq(reservations.id, reservation.id));
		await tx
			.update(appointments)
			.set({ status: appointmentStatusFor(options.to) })
			.where(eq(appointments.id, reservation.appointmentId));
		await recordHistory(tx, {
			reservationId: reservation.id,
			fromStatus: reservation.status,
			toStatus: options.to,
			actorUserId: input.actorUserId,
			reason: input.reason ?? options.defaultReason,
		});

		const customerType = RESERVATION_STATUS_NOTIFICATION[options.to];
		if (customerType) {
			await notifyReservationCustomer(tx, reservation, customerType);
		}

		return {
			...reservation,
			status: options.to,
			released,
		};
	});
}

/** PENDING/CONFIRMED -> READY (garments prepared for the fitting). */
export async function markReady(
	db: Database,
	input: ReservationTransitionInput,
) {
	return await transition(db, input, {
		from: ["PENDING", "CONFIRMED"],
		to: "READY",
		release: false,
		defaultReason: "Reservation marked ready",
	});
}

/**
 * CONFIRMED/READY -> COMPLETED. Per R-004 there is no take-home hold after the
 * fitting, so completion releases the allocation exactly once.
 */
export async function completeReservation(
	db: Database,
	input: ReservationTransitionInput,
) {
	return await transition(db, input, {
		from: ["CONFIRMED", "READY"],
		to: "COMPLETED",
		release: true,
		defaultReason: "Fitting completed",
	});
}

/** CONFIRMED/READY -> NO_SHOW, releasing the held stock. */
export async function markNoShow(
	db: Database,
	input: ReservationTransitionInput,
) {
	return await transition(db, input, {
		from: ["CONFIRMED", "READY"],
		to: "NO_SHOW",
		release: true,
		defaultReason: "Customer did not attend",
	});
}

/**
 * MANAGER/OWNER override (R-002). A reason is mandatory and is stored in the
 * append-only status history. Moving to a terminal state releases any remaining
 * allocation; moving back to a holding state does not re-allocate stock (that
 * would need a manual allocation, which is out of this slice).
 */
export async function overrideStatus(db: Database, input: OverrideStatusInput) {
	if (!input.reason.trim()) {
		throw new ServiceError("BAD_REQUEST", "A reason is required");
	}

	return await db.transaction(async (tx) => {
		const reservation = await lockReservation(tx, input.reservationId);

		if (reservation.status === input.toStatus) {
			throw new ServiceError(
				"CONFLICT",
				`Reservation is already ${input.toStatus}`,
			);
		}

		if (ACTIVE_STATUSES.includes(input.toStatus)) {
			const [held] = await tx
				.select({ held: sql<number>`count(*)::int` })
				.from(reservationAllocations)
				.innerJoin(
					reservationItems,
					eq(reservationItems.id, reservationAllocations.reservationItemId),
				)
				.where(
					and(
						eq(reservationItems.reservationId, reservation.id),
						isNull(reservationAllocations.releasedAt),
					),
				);
			if ((held?.held ?? 0) === 0) {
				throw new ServiceError(
					"CONFLICT",
					"Cannot move a reservation with no held allocations back to an active status",
				);
			}
		}

		const releases = !ACTIVE_STATUSES.includes(input.toStatus);
		const released = releases
			? await releaseAllocations(tx, reservation.id)
			: 0;

		await tx
			.update(reservations)
			.set({ status: input.toStatus })
			.where(eq(reservations.id, reservation.id));
		await tx
			.update(appointments)
			.set({ status: appointmentStatusFor(input.toStatus) })
			.where(eq(appointments.id, reservation.appointmentId));
		await recordHistory(tx, {
			reservationId: reservation.id,
			fromStatus: reservation.status,
			toStatus: input.toStatus,
			actorUserId: input.actorUserId,
			reason: input.reason.trim(),
		});

		const customerType = RESERVATION_STATUS_NOTIFICATION[input.toStatus];
		if (customerType) {
			await notifyReservationCustomer(tx, reservation, customerType);
		}

		return {
			...reservation,
			status: input.toStatus,
			released,
		};
	});
}

/**
 * Expire stock holds whose expires_at has passed. Each reservation is processed
 * in its own transaction under a row lock and re-checked, so concurrent or
 * repeated runs release exactly once. Non-expired reservations are untouched.
 */
export async function expireReservations(
	db: Database,
	options: { now?: Date; limit?: number } = {},
): Promise<ExpireResult> {
	const now = options.now ?? new Date();
	const candidates = await db
		.select({ id: reservations.id })
		.from(reservations)
		.where(
			and(
				inArray(reservations.status, ACTIVE_STATUSES),
				isNotNull(reservations.expiresAt),
				lte(reservations.expiresAt, now),
			),
		)
		.orderBy(asc(reservations.expiresAt))
		.limit(options.limit ?? 500);

	let expired = 0;
	let skipped = 0;

	for (const candidate of candidates) {
		const didExpire = await db.transaction(async (tx) => {
			const [reservation] = await tx
				.select()
				.from(reservations)
				.where(eq(reservations.id, candidate.id))
				.for("update");

			if (
				!reservation ||
				!ACTIVE_STATUSES.includes(reservation.status) ||
				!reservation.expiresAt ||
				reservation.expiresAt.getTime() > now.getTime()
			) {
				return false;
			}

			await releaseAllocations(tx, reservation.id);

			// An unpaid priority hold expires like any other pending hold: the
			// provider charge is abandoned and the extra slot becomes free.
			let priorityFeeStatus = reservation.priorityFeeStatus;
			let priorityFeeMinor = reservation.priorityFeeMinor;
			if (reservation.priorityFeeStatus === "PENDING") {
				await tx
					.update(reservationPayments)
					.set({ status: "FAILED" })
					.where(
						and(
							eq(reservationPayments.reservationId, reservation.id),
							eq(reservationPayments.status, "PENDING"),
						),
					);
				priorityFeeStatus = "NONE";
				priorityFeeMinor = 0;
			}

			await tx
				.update(reservations)
				.set({ status: "EXPIRED", priorityFeeStatus, priorityFeeMinor })
				.where(eq(reservations.id, reservation.id));
			await tx
				.update(appointments)
				.set({ status: "CANCELLED" })
				.where(eq(appointments.id, reservation.appointmentId));
			await recordHistory(tx, {
				reservationId: reservation.id,
				fromStatus: reservation.status,
				toStatus: "EXPIRED",
				actorUserId: null,
				reason: "Stock hold expired",
			});
			await notifyReservationCustomer(tx, reservation, "RESERVATION_EXPIRED");

			return true;
		});

		if (didExpire) {
			expired += 1;
		} else {
			skipped += 1;
		}
	}

	return { expired, skipped };
}
