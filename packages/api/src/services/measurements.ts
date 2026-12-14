import type { Database } from "@jamcas-boutique/db";
import {
	customerMeasurementProfiles,
	customerProfiles,
	type measurementUnit,
} from "@jamcas-boutique/db/schema/customers";
import { and, desc, eq } from "drizzle-orm";

import {
	findCustomerProfile,
	getOrCreateCustomerProfile,
} from "./customer-profile";
import { ServiceError } from "./errors";

/**
 * Customer measurement snapshots (FR-06; M-001, M-002).
 *
 * Every value is stored in centimetres as numeric(5,1); `unit` is only the
 * customer's display preference. Customers can only reach their own history;
 * staff reads are limited to OWNER/MANAGER at the router boundary.
 */

export type MeasurementUnit = (typeof measurementUnit.enumValues)[number];
export type MeasurementRow = typeof customerMeasurementProfiles.$inferSelect;

export type MeasurementValues = {
	bustCm?: number | null;
	waistCm?: number | null;
	hipsCm?: number | null;
	heightCm?: number | null;
	inseamCm?: number | null;
	shoulderCm?: number | null;
	sleeveCm?: number | null;
};

export type CreateMeasurementInput = MeasurementValues & {
	unit?: MeasurementUnit;
	notes?: string | null;
	recordedAt?: Date;
};

export type UpdateMeasurementInput = MeasurementValues & {
	unit?: MeasurementUnit;
	notes?: string | null;
};

const MEASUREMENT_FIELDS = [
	["bustCm", "Bust"],
	["waistCm", "Waist"],
	["hipsCm", "Hips"],
	["heightCm", "Height"],
	["inseamCm", "Inseam"],
	["shoulderCm", "Shoulder"],
	["sleeveCm", "Sleeve"],
] as const satisfies readonly (readonly [keyof MeasurementValues, string])[];

const MIN_CM = 20;
const MAX_CM = 300;

/** Validate supplied values: 20-300 cm in half-centimetre steps. */
function assertMeasurementValues(values: MeasurementValues) {
	for (const [field, label] of MEASUREMENT_FIELDS) {
		const value = values[field];
		if (value === undefined || value === null) {
			continue;
		}
		if (
			typeof value !== "number" ||
			!Number.isFinite(value) ||
			value < MIN_CM ||
			value > MAX_CM
		) {
			throw new ServiceError(
				"BAD_REQUEST",
				`${label} must be between ${MIN_CM} and ${MAX_CM} cm`,
			);
		}
		if (!Number.isInteger(value * 2)) {
			throw new ServiceError(
				"BAD_REQUEST",
				`${label} must be a whole or half centimetre`,
			);
		}
	}
}

function hasMeasurement(values: MeasurementValues) {
	return MEASUREMENT_FIELDS.some(([field]) => {
		const value = values[field];
		return value !== undefined && value !== null;
	});
}

function assertUnit(unit: MeasurementUnit | undefined) {
	if (unit !== undefined && unit !== "CM" && unit !== "IN") {
		throw new ServiceError("BAD_REQUEST", "Unit must be CM or IN");
	}
}

/** The signed-in customer's measurement history, newest first. */
export async function listMyMeasurements(
	db: Database,
	userId: string,
): Promise<MeasurementRow[]> {
	const profile = await findCustomerProfile(db, userId);
	if (!profile) {
		return [];
	}

	return await db
		.select()
		.from(customerMeasurementProfiles)
		.where(eq(customerMeasurementProfiles.customerProfileId, profile.id))
		.orderBy(
			desc(customerMeasurementProfiles.recordedAt),
			desc(customerMeasurementProfiles.createdAt),
		);
}

/** Record a new snapshot for the signed-in customer, creating the profile. */
export async function createMeasurement(
	db: Database,
	userId: string,
	input: CreateMeasurementInput,
): Promise<MeasurementRow> {
	assertUnit(input.unit);
	assertMeasurementValues(input);
	if (!hasMeasurement(input)) {
		throw new ServiceError(
			"BAD_REQUEST",
			"At least one measurement is required",
		);
	}
	if (input.recordedAt && Number.isNaN(input.recordedAt.getTime())) {
		throw new ServiceError("BAD_REQUEST", "Invalid recordedAt");
	}

	const profile = await getOrCreateCustomerProfile(db, userId);
	const [row] = await db
		.insert(customerMeasurementProfiles)
		.values({
			customerProfileId: profile.id,
			unit: input.unit ?? "CM",
			bustCm: input.bustCm ?? null,
			waistCm: input.waistCm ?? null,
			hipsCm: input.hipsCm ?? null,
			heightCm: input.heightCm ?? null,
			inseamCm: input.inseamCm ?? null,
			shoulderCm: input.shoulderCm ?? null,
			sleeveCm: input.sleeveCm ?? null,
			notes: input.notes ?? null,
			...(input.recordedAt ? { recordedAt: input.recordedAt } : {}),
		})
		.returning();
	if (!row) {
		throw new ServiceError("CONFLICT", "Measurement could not be stored");
	}
	return row;
}

/**
 * Update one of the signed-in customer's snapshots. Rows belonging to another
 * customer are reported as NOT_FOUND, never as FORBIDDEN, so ids do not leak.
 */
export async function updateMeasurement(
	db: Database,
	userId: string,
	id: string,
	input: UpdateMeasurementInput,
): Promise<MeasurementRow> {
	const profile = await findCustomerProfile(db, userId);
	if (!profile) {
		throw new ServiceError("NOT_FOUND", "Measurement not found");
	}

	const [existing] = await db
		.select()
		.from(customerMeasurementProfiles)
		.where(
			and(
				eq(customerMeasurementProfiles.id, id),
				eq(customerMeasurementProfiles.customerProfileId, profile.id),
			),
		);
	if (!existing) {
		throw new ServiceError("NOT_FOUND", "Measurement not found");
	}

	assertUnit(input.unit);
	assertMeasurementValues(input);

	const merged: MeasurementValues = {
		bustCm: input.bustCm !== undefined ? input.bustCm : existing.bustCm,
		waistCm: input.waistCm !== undefined ? input.waistCm : existing.waistCm,
		hipsCm: input.hipsCm !== undefined ? input.hipsCm : existing.hipsCm,
		heightCm: input.heightCm !== undefined ? input.heightCm : existing.heightCm,
		inseamCm: input.inseamCm !== undefined ? input.inseamCm : existing.inseamCm,
		shoulderCm:
			input.shoulderCm !== undefined ? input.shoulderCm : existing.shoulderCm,
		sleeveCm: input.sleeveCm !== undefined ? input.sleeveCm : existing.sleeveCm,
	};
	if (!hasMeasurement(merged)) {
		throw new ServiceError(
			"BAD_REQUEST",
			"At least one measurement must remain",
		);
	}

	const [row] = await db
		.update(customerMeasurementProfiles)
		.set({
			...merged,
			...(input.unit !== undefined ? { unit: input.unit } : {}),
			...(input.notes !== undefined ? { notes: input.notes } : {}),
		})
		.where(
			and(
				eq(customerMeasurementProfiles.id, id),
				eq(customerMeasurementProfiles.customerProfileId, profile.id),
			),
		)
		.returning();
	if (!row) {
		throw new ServiceError("NOT_FOUND", "Measurement not found");
	}
	return row;
}

/** Delete one of the signed-in customer's snapshots. */
export async function removeMeasurement(
	db: Database,
	userId: string,
	id: string,
): Promise<{ id: string }> {
	const profile = await findCustomerProfile(db, userId);
	if (!profile) {
		throw new ServiceError("NOT_FOUND", "Measurement not found");
	}

	const [row] = await db
		.delete(customerMeasurementProfiles)
		.where(
			and(
				eq(customerMeasurementProfiles.id, id),
				eq(customerMeasurementProfiles.customerProfileId, profile.id),
			),
		)
		.returning({ id: customerMeasurementProfiles.id });
	if (!row) {
		throw new ServiceError("NOT_FOUND", "Measurement not found");
	}
	return row;
}

/**
 * Staff read of one customer's measurement history (M-002). Only OWNER and
 * MANAGER reach this; SALES and INVENTORY are refused at the router.
 */
export async function listMeasurementsForStaff(
	db: Database,
	customerProfileId: string,
	options: { limit: number; offset: number } = { limit: 50, offset: 0 },
): Promise<MeasurementRow[]> {
	const [profile] = await db
		.select({ id: customerProfiles.id })
		.from(customerProfiles)
		.where(eq(customerProfiles.id, customerProfileId));
	if (!profile) {
		throw new ServiceError("NOT_FOUND", "Customer profile not found");
	}

	return await db
		.select()
		.from(customerMeasurementProfiles)
		.where(eq(customerMeasurementProfiles.customerProfileId, customerProfileId))
		.orderBy(
			desc(customerMeasurementProfiles.recordedAt),
			desc(customerMeasurementProfiles.createdAt),
		)
		.limit(options.limit)
		.offset(options.offset);
}
