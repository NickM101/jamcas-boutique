import type { Database } from "@jamcas-boutique/db";
import { branches, branchSettings } from "@jamcas-boutique/db/schema/branches";
import { eq } from "drizzle-orm";

import { ServiceError } from "../errors";
import { recordAudit } from "./audit";
import { auditValue, pgFailure, type Transaction } from "./shared";

export async function listBranches(db: Database) {
	return await db.select().from(branches).orderBy(branches.name);
}

async function assertBranch(tx: Transaction, branchId: string) {
	const [branch] = await tx
		.select({ id: branches.id })
		.from(branches)
		.where(eq(branches.id, branchId))
		.for("update");
	if (!branch) {
		throw new ServiceError("NOT_FOUND", "Branch not found");
	}
	return branch;
}

export type CreateBranchInput = {
	name: string;
	address?: string | null;
	phone?: string | null;
	active?: boolean;
	actorUserId: string;
};

/** OWNER-only branch creation. Default settings are created with the branch. */
export async function createBranch(db: Database, input: CreateBranchInput) {
	return await db.transaction(async (tx) => {
		const [branch] = await tx
			.insert(branches)
			.values({
				name: input.name,
				address: input.address ?? null,
				phone: input.phone ?? null,
				active: input.active ?? true,
			})
			.returning();
		if (!branch) {
			throw new ServiceError("CONFLICT", "Branch could not be created");
		}

		const [settings] = await tx
			.insert(branchSettings)
			.values({ branchId: branch.id })
			.returning();
		if (!settings) {
			throw new ServiceError(
				"CONFLICT",
				"Branch settings could not be created",
			);
		}

		await recordAudit(tx, {
			actorUserId: input.actorUserId,
			action: "branch.create",
			entityType: "branch",
			entityId: branch.id,
			after: auditValue({ ...branch, settings }),
		});

		return { ...branch, settings };
	});
}

export type UpdateBranchInput = {
	branchId: string;
	name?: string;
	address?: string | null;
	phone?: string | null;
	active?: boolean;
	actorUserId: string;
};

export async function updateBranch(db: Database, input: UpdateBranchInput) {
	return await db.transaction(async (tx) => {
		const [existing] = await tx
			.select()
			.from(branches)
			.where(eq(branches.id, input.branchId))
			.for("update");
		if (!existing) {
			throw new ServiceError("NOT_FOUND", "Branch not found");
		}

		const [updated] = await tx
			.update(branches)
			.set({
				name: input.name ?? existing.name,
				address: input.address === undefined ? existing.address : input.address,
				phone: input.phone === undefined ? existing.phone : input.phone,
				active: input.active ?? existing.active,
			})
			.where(eq(branches.id, input.branchId))
			.returning();
		if (!updated) {
			throw new ServiceError("NOT_FOUND", "Branch not found");
		}

		await recordAudit(tx, {
			actorUserId: input.actorUserId,
			action: "branch.update",
			entityType: "branch",
			entityId: updated.id,
			before: auditValue(existing),
			after: auditValue(updated),
		});

		return updated;
	});
}

export async function getBranchSettings(db: Database, branchId: string) {
	const [settings] = await db
		.select()
		.from(branchSettings)
		.where(eq(branchSettings.branchId, branchId));
	if (!settings) {
		throw new ServiceError("NOT_FOUND", "Branch settings not found");
	}
	return settings;
}

export type UpdateBranchSettingsInput = {
	branchId: string;
	timezone?: string;
	openingTime?: string;
	closingTime?: string;
	closedWeekdays?: number[];
	appointmentSlotMinutes?: number;
	fittingCapacity?: number;
	holdGraceMinutes?: number;
	pendingExpiryHours?: number;
	requiresReservationConfirmation?: boolean;
	maxDiscountPercent?: number;
	onlineSaleHoldMinutes?: number;
	actorUserId: string;
};

/**
 * Validate the settings that the database also constrains, so callers get a
 * domain error instead of a raw constraint violation (R-001, A-004).
 */
function assertSettings(input: UpdateBranchSettingsInput) {
	const opening = input.openingTime;
	const closing = input.closingTime;
	if (opening !== undefined && closing !== undefined && opening >= closing) {
		throw new ServiceError(
			"BAD_REQUEST",
			"Opening time must be before closing",
		);
	}
	if (
		input.appointmentSlotMinutes !== undefined &&
		input.appointmentSlotMinutes <= 0
	) {
		throw new ServiceError("BAD_REQUEST", "Appointment slot must be positive");
	}
	if (input.fittingCapacity !== undefined && input.fittingCapacity <= 0) {
		throw new ServiceError("BAD_REQUEST", "Fitting capacity must be positive");
	}
	if (input.holdGraceMinutes !== undefined && input.holdGraceMinutes < 0) {
		throw new ServiceError("BAD_REQUEST", "Hold grace cannot be negative");
	}
	if (input.pendingExpiryHours !== undefined && input.pendingExpiryHours <= 0) {
		throw new ServiceError("BAD_REQUEST", "Pending expiry must be positive");
	}
	if (
		input.onlineSaleHoldMinutes !== undefined &&
		input.onlineSaleHoldMinutes <= 0
	) {
		throw new ServiceError("BAD_REQUEST", "Online hold must be positive");
	}
	if (
		input.maxDiscountPercent !== undefined &&
		(input.maxDiscountPercent < 0 || input.maxDiscountPercent > 100)
	) {
		throw new ServiceError("BAD_REQUEST", "Discount ceiling must be 0-100");
	}
	if (input.closedWeekdays) {
		const unique = new Set(input.closedWeekdays);
		if (
			unique.size !== input.closedWeekdays.length ||
			input.closedWeekdays.some((day) => day < 0 || day > 6)
		) {
			throw new ServiceError(
				"BAD_REQUEST",
				"Closed weekdays must be unique values between 0 and 6",
			);
		}
	}
}

export async function updateBranchSettings(
	db: Database,
	input: UpdateBranchSettingsInput,
) {
	assertSettings(input);

	try {
		return await db.transaction(async (tx) => {
			await assertBranch(tx, input.branchId);
			const [existing] = await tx
				.select()
				.from(branchSettings)
				.where(eq(branchSettings.branchId, input.branchId))
				.for("update");
			if (!existing) {
				throw new ServiceError("NOT_FOUND", "Branch settings not found");
			}

			const next = {
				timezone: input.timezone ?? existing.timezone,
				openingTime: input.openingTime ?? existing.openingTime,
				closingTime: input.closingTime ?? existing.closingTime,
				closedWeekdays: input.closedWeekdays ?? existing.closedWeekdays,
				appointmentSlotMinutes:
					input.appointmentSlotMinutes ?? existing.appointmentSlotMinutes,
				fittingCapacity: input.fittingCapacity ?? existing.fittingCapacity,
				holdGraceMinutes: input.holdGraceMinutes ?? existing.holdGraceMinutes,
				pendingExpiryHours:
					input.pendingExpiryHours ?? existing.pendingExpiryHours,
				requiresReservationConfirmation:
					input.requiresReservationConfirmation ??
					existing.requiresReservationConfirmation,
				maxDiscountPercent:
					input.maxDiscountPercent ?? existing.maxDiscountPercent,
				onlineSaleHoldMinutes:
					input.onlineSaleHoldMinutes ?? existing.onlineSaleHoldMinutes,
			};
			if (next.openingTime >= next.closingTime) {
				throw new ServiceError(
					"BAD_REQUEST",
					"Opening time must be before closing",
				);
			}

			const [updated] = await tx
				.update(branchSettings)
				.set(next)
				.where(eq(branchSettings.branchId, input.branchId))
				.returning();
			if (!updated) {
				throw new ServiceError("NOT_FOUND", "Branch settings not found");
			}

			await recordAudit(tx, {
				actorUserId: input.actorUserId,
				action: "branchSettings.update",
				entityType: "branch_settings",
				entityId: updated.id,
				before: auditValue(existing),
				after: auditValue(updated),
			});

			return updated;
		});
	} catch (error) {
		if (error instanceof ServiceError) {
			throw error;
		}
		if (pgFailure(error)?.code === "23514") {
			throw new ServiceError("BAD_REQUEST", "Invalid branch settings");
		}
		throw error;
	}
}
