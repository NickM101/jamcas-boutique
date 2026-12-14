import { z } from "zod";

import { branchScopeFor, requireRole, type StaffRole } from "../authz";
import type { Context } from "../context";
import { authedProcedure, publicProcedure, router } from "../index";
import * as reservations from "../services/reservations";
import { runService } from "./errors";

/** Every staff role may read reservations for a branch it is assigned to. */
const RESERVATION_READ_ROLES = [
	"OWNER",
	"MANAGER",
	"SALES",
	"INVENTORY",
] as const satisfies readonly StaffRole[];

/** Preparing garments is an inventory-floor task. */
const RESERVATION_READY_ROLES = [
	"OWNER",
	"MANAGER",
	"INVENTORY",
] as const satisfies readonly StaffRole[];

/** Completing or marking a no-show is a customer-facing sales task. */
const RESERVATION_COMPLETE_ROLES = [
	"OWNER",
	"MANAGER",
	"SALES",
] as const satisfies readonly StaffRole[];

/** Manual overrides are restricted to branch management (R-002). */
const RESERVATION_OVERRIDE_ROLES = [
	"OWNER",
	"MANAGER",
] as const satisfies readonly StaffRole[];

const reservationStatus = z.enum([
	"PENDING",
	"CONFIRMED",
	"READY",
	"COMPLETED",
	"CANCELLED",
	"EXPIRED",
	"NO_SHOW",
]);

const reservationIdInput = z.object({ reservationId: z.uuid() });

const reservationItemInput = z.object({
	variantId: z.uuid(),
	quantity: z.number().int().positive().max(50),
});

const createReservationInput = z.object({
	branchId: z.uuid(),
	startAt: z.iso.datetime({ offset: true }),
	items: z.array(reservationItemInput).min(1).max(20),
	notes: z.string().trim().max(500).optional(),
	fullName: z.string().trim().max(200).optional(),
	phone: z.string().trim().max(30).optional(),
	/** Request the paid priority fitting slot (PR-001). */
	priority: z.boolean().optional(),
});

const confirmPriorityPaymentInput = z.object({
	/** Reservation reference shown to the customer. */
	reference: z.string().trim().min(1).max(100),
	/** Optional provider reference echoed back by the payment client. */
	providerReference: z.string().trim().min(1).max(200).optional(),
});

const availabilityInput = z.object({
	branchId: z.uuid(),
	date: z.iso.date(),
});

const listInput = z
	.object({
		branchId: z.uuid().optional(),
		status: reservationStatus.optional(),
		/** Inclusive appointment start date range, Nairobi calendar days. */
		from: z.iso.date().optional(),
		to: z.iso.date().optional(),
		limit: z.number().int().min(1).max(100).default(20),
		offset: z.number().int().min(0).default(0),
	})
	.refine((value) => !value.from || !value.to || value.from <= value.to, {
		message: "from must be on or before to",
		path: ["to"],
	});

const cancelInput = z.object({
	reservationId: z.uuid(),
	reason: z.string().trim().max(500).optional(),
});

const overrideInput = z.object({
	reservationId: z.uuid(),
	status: reservationStatus,
	reason: z.string().trim().min(1).max(500),
});

/**
 * Load a reservation and require a staff role at its branch. The branch is
 * always taken from the stored appointment, never from the client.
 */
async function requireStaffAtReservation(
	ctx: Context,
	reservationId: string,
	roles: readonly StaffRole[],
) {
	const detail = await runService(() =>
		reservations.getReservationDetail(ctx.db, reservationId),
	);
	await requireRole(ctx.db, ctx.session, roles, detail.branch.id);
	return detail;
}

export const reservationsRouter = router({
	/** Public fitting availability for one branch and calendar date. */
	availability: publicProcedure
		.input(availabilityInput)
		.query(async ({ ctx, input }) =>
			runService(() => reservations.getAvailability(ctx.db, input)),
		),

	/** Customer booking: the customer always comes from the session. */
	create: authedProcedure
		.input(createReservationInput)
		.mutation(async ({ ctx, input }) =>
			runService(() =>
				reservations.createReservation(ctx.db, {
					...input,
					startAt: new Date(input.startAt),
					customerUserId: ctx.session.user.id,
				}),
			),
		),

	/**
	 * Confirm the priority fitting fee after the provider charge. The owning
	 * customer or staff at the reservation's branch may confirm, and the
	 * optional provider reference must match the stored payment.
	 */
	confirmPriorityPayment: authedProcedure
		.input(confirmPriorityPaymentInput)
		.mutation(async ({ ctx, input }) => {
			const detail = await runService(() =>
				reservations.getReservationDetailByReference(ctx.db, input.reference),
			);
			const isOwner = detail.customerProfile.userId === ctx.session.user.id;
			if (!isOwner) {
				await requireRole(
					ctx.db,
					ctx.session,
					RESERVATION_READ_ROLES,
					detail.branch.id,
				);
			}
			return runService(() =>
				reservations.confirmPriorityPayment(ctx.db, {
					...input,
					actorUserId: ctx.session.user.id,
				}),
			);
		}),

	/** The signed-in customer's own reservations. */
	mine: authedProcedure
		.input(
			z
				.object({
					limit: z.number().int().min(1).max(100).default(50),
					offset: z.number().int().min(0).default(0),
				})
				.default({ limit: 50, offset: 0 }),
		)
		.query(async ({ ctx, input }) =>
			reservations.listCustomerReservations(ctx.db, ctx.session.user.id, input),
		),

	/**
	 * Cancel. Customers may only cancel their own reservation; staff may
	 * cancel within a branch they are assigned to.
	 */
	cancel: authedProcedure
		.input(cancelInput)
		.mutation(async ({ ctx, input }) => {
			const detail = await runService(() =>
				reservations.getReservationDetail(ctx.db, input.reservationId),
			);
			const isOwner = detail.customerProfile.userId === ctx.session.user.id;
			if (!isOwner) {
				await requireRole(
					ctx.db,
					ctx.session,
					RESERVATION_READ_ROLES,
					detail.branch.id,
				);
			}
			return runService(() =>
				reservations.cancelReservation(ctx.db, {
					...input,
					actorUserId: ctx.session.user.id,
				}),
			);
		}),

	/** Staff list within the caller's branch scope (OWNER: all branches). */
	staffList: authedProcedure.input(listInput).query(async ({ ctx, input }) => {
		const caller = input.branchId
			? await requireRole(
					ctx.db,
					ctx.session,
					RESERVATION_READ_ROLES,
					input.branchId,
				)
			: await requireRole(ctx.db, ctx.session, RESERVATION_READ_ROLES);

		return await reservations.listReservations(ctx.db, {
			...input,
			branchIds: branchScopeFor(caller, RESERVATION_READ_ROLES),
		});
	}),

	staffGet: authedProcedure
		.input(reservationIdInput)
		.query(async ({ ctx, input }) =>
			requireStaffAtReservation(
				ctx,
				input.reservationId,
				RESERVATION_READ_ROLES,
			),
		),

	markReady: authedProcedure
		.input(reservationIdInput)
		.mutation(async ({ ctx, input }) => {
			await requireStaffAtReservation(
				ctx,
				input.reservationId,
				RESERVATION_READY_ROLES,
			);
			return runService(() =>
				reservations.markReady(ctx.db, {
					reservationId: input.reservationId,
					actorUserId: ctx.session.user.id,
				}),
			);
		}),

	complete: authedProcedure
		.input(reservationIdInput)
		.mutation(async ({ ctx, input }) => {
			await requireStaffAtReservation(
				ctx,
				input.reservationId,
				RESERVATION_COMPLETE_ROLES,
			);
			return runService(() =>
				reservations.completeReservation(ctx.db, {
					reservationId: input.reservationId,
					actorUserId: ctx.session.user.id,
				}),
			);
		}),

	noShow: authedProcedure
		.input(reservationIdInput)
		.mutation(async ({ ctx, input }) => {
			await requireStaffAtReservation(
				ctx,
				input.reservationId,
				RESERVATION_COMPLETE_ROLES,
			);
			return runService(() =>
				reservations.markNoShow(ctx.db, {
					reservationId: input.reservationId,
					actorUserId: ctx.session.user.id,
				}),
			);
		}),

	/** Manager/owner override with a mandatory, audited reason. */
	override: authedProcedure
		.input(overrideInput)
		.mutation(async ({ ctx, input }) => {
			await requireStaffAtReservation(
				ctx,
				input.reservationId,
				RESERVATION_OVERRIDE_ROLES,
			);
			return runService(() =>
				reservations.overrideStatus(ctx.db, {
					reservationId: input.reservationId,
					toStatus: input.status,
					reason: input.reason,
					actorUserId: ctx.session.user.id,
				}),
			);
		}),
});
