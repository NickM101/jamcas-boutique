import { z } from "zod";

import { requireRole, type StaffRole } from "../authz";
import { authedProcedure, router } from "../index";
import * as measurements from "../services/measurements";
import { runService } from "./errors";

/** Measurements are personal data: only OWNER/MANAGER may read them (M-002). */
const MEASUREMENT_STAFF_ROLES = [
	"OWNER",
	"MANAGER",
] as const satisfies readonly StaffRole[];

const measurementValue = z.number().min(20).max(300).multipleOf(0.5);

const measurementFields = {
	bustCm: measurementValue.nullable().optional(),
	waistCm: measurementValue.nullable().optional(),
	hipsCm: measurementValue.nullable().optional(),
	heightCm: measurementValue.nullable().optional(),
	inseamCm: measurementValue.nullable().optional(),
	shoulderCm: measurementValue.nullable().optional(),
	sleeveCm: measurementValue.nullable().optional(),
};

const unit = z.enum(["CM", "IN"]);

function hasAnyMeasurement(value: Record<string, unknown>) {
	return [
		"bustCm",
		"waistCm",
		"hipsCm",
		"heightCm",
		"inseamCm",
		"shoulderCm",
		"sleeveCm",
	].some((field) => value[field] !== undefined && value[field] !== null);
}

const createInput = z
	.object({
		unit: unit.optional(),
		...measurementFields,
		notes: z.string().trim().max(1000).nullable().optional(),
		recordedAt: z.iso.datetime({ offset: true }).optional(),
	})
	.refine(hasAnyMeasurement, "At least one measurement is required");

const updateInput = z
	.object({
		id: z.uuid(),
		unit: unit.optional(),
		...measurementFields,
		notes: z.string().trim().max(1000).nullable().optional(),
	})
	.refine(
		(value) =>
			Object.entries(value).some(
				([key, entry]) => key !== "id" && entry !== undefined,
			),
		"Nothing to update",
	);

const staffListInput = z.object({
	customerProfileId: z.uuid(),
	limit: z.number().int().min(1).max(100).default(50),
	offset: z.number().int().min(0).default(0),
});

export const measurementsRouter = router({
	/** The signed-in customer's own history, newest first. */
	me: authedProcedure.query(async ({ ctx }) =>
		measurements.listMyMeasurements(ctx.db, ctx.session.user.id),
	),

	create: authedProcedure.input(createInput).mutation(async ({ ctx, input }) =>
		runService(() =>
			measurements.createMeasurement(ctx.db, ctx.session.user.id, {
				...input,
				recordedAt: input.recordedAt ? new Date(input.recordedAt) : undefined,
			}),
		),
	),

	update: authedProcedure
		.input(updateInput)
		.mutation(async ({ ctx, input }) =>
			runService(() =>
				measurements.updateMeasurement(
					ctx.db,
					ctx.session.user.id,
					input.id,
					input,
				),
			),
		),

	remove: authedProcedure
		.input(z.object({ id: z.uuid() }))
		.mutation(async ({ ctx, input }) =>
			runService(() =>
				measurements.removeMeasurement(ctx.db, ctx.session.user.id, input.id),
			),
		),

	/** Staff read for customer support: OWNER/MANAGER only. */
	staffList: authedProcedure
		.input(staffListInput)
		.query(async ({ ctx, input }) => {
			await requireRole(ctx.db, ctx.session, MEASUREMENT_STAFF_ROLES);
			return runService(() =>
				measurements.listMeasurementsForStaff(ctx.db, input.customerProfileId, {
					limit: input.limit,
					offset: input.offset,
				}),
			);
		}),
});
