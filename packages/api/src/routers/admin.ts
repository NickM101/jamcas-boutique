import { z } from "zod";

import {
	branchScopeFor,
	INVENTORY_ROLES,
	requireRole,
	type StaffRole,
} from "../authz";
import type { Context } from "../context";
import { authedProcedure, router } from "../index";
import * as auditService from "../services/admin/audit";
import * as branchesService from "../services/admin/branches";
import * as catalogueService from "../services/admin/catalogue";
import * as customersService from "../services/admin/customers";
import * as loyaltyRulesService from "../services/admin/loyalty";
import * as reportsService from "../services/admin/reports";
import * as stockNotificationsService from "../services/admin/stock-notifications";
import * as usersService from "../services/admin/users";
import * as inventoryService from "../services/inventory";
import * as unitsService from "../services/units";
import { runService } from "./errors";

/** A-001: catalogue and settings writes are OWNER/MANAGER. */
const CATALOGUE_WRITE_ROLES = [
	"OWNER",
	"MANAGER",
] as const satisfies readonly StaffRole[];

/** INVENTORY may read catalogue data. */
const CATALOGUE_READ_ROLES = [
	"OWNER",
	"MANAGER",
	"INVENTORY",
] as const satisfies readonly StaffRole[];

/** Branch settings are readable by staff who see stock; only OWNER edits. */
const SETTINGS_READ_ROLES = [
	"OWNER",
	"MANAGER",
	"INVENTORY",
] as const satisfies readonly StaffRole[];

const BRANCH_ADMIN_ROLES = [
	"OWNER",
	"MANAGER",
] as const satisfies readonly StaffRole[];

const OWNER_ONLY = ["OWNER"] as const satisfies readonly StaffRole[];

const CUSTOMER_DIRECTORY_ROLES = [
	"OWNER",
	"MANAGER",
] as const satisfies readonly StaffRole[];

const REPORT_ROLES = [
	"OWNER",
	"MANAGER",
] as const satisfies readonly StaffRole[];

const staffRole = z.enum(["OWNER", "MANAGER", "SALES", "INVENTORY"]);

const unitStatus = z.enum([
	"IN_STOCK",
	"RESERVED",
	"SOLD",
	"IN_TRANSFER",
	"DAMAGED",
]);

const trackingMode = z.enum(["QUANTITY", "SERIALIZED"]);

const pagination = {
	limit: z.number().int().min(1).max(100).default(20),
	offset: z.number().int().min(0).default(0),
};

const money = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const optionalText = z.string().trim().max(2000).nullable().optional();
const timeOfDay = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM");

const dateRange = z
	.object({ from: z.coerce.date(), to: z.coerce.date() })
	.refine((range) => range.from <= range.to, {
		message: "from must be before to",
	});

const productIdInput = z.object({ productId: z.uuid() });

const imageIdInput = z.object({ imageId: z.uuid() });

const productsRouter = router({
	list: authedProcedure
		.input(
			z.object({
				search: z.string().trim().min(1).max(100).optional(),
				categoryId: z.uuid().optional(),
				active: z.boolean().optional(),
				...pagination,
			}),
		)
		.query(async ({ ctx, input }) => {
			await requireRole(ctx.db, ctx.session, CATALOGUE_READ_ROLES);
			return await catalogueService.listProducts(ctx.db, input);
		}),

	get: authedProcedure.input(productIdInput).query(async ({ ctx, input }) => {
		await requireRole(ctx.db, ctx.session, CATALOGUE_READ_ROLES);
		return runService(() =>
			catalogueService.getProduct(ctx.db, input.productId),
		);
	}),

	create: authedProcedure
		.input(
			z.object({
				styleNumber: z.string().trim().min(1).max(50),
				slug: z.string().trim().min(1).max(120).optional(),
				name: z.string().trim().min(1).max(200),
				description: optionalText,
				categoryId: z.uuid().optional(),
				basePriceMinor: money,
				occasionIds: z.array(z.uuid()).max(20).optional(),
				active: z.boolean().optional(),
			}),
		)
		.mutation(async ({ ctx, input }) => {
			const caller = await requireRole(
				ctx.db,
				ctx.session,
				CATALOGUE_WRITE_ROLES,
			);
			return runService(() =>
				catalogueService.createProduct(ctx.db, {
					...input,
					actorUserId: caller.userId,
				}),
			);
		}),

	update: authedProcedure
		.input(
			z.object({
				productId: z.uuid(),
				styleNumber: z.string().trim().min(1).max(50).optional(),
				slug: z.string().trim().min(1).max(120).optional(),
				name: z.string().trim().min(1).max(200).optional(),
				description: optionalText,
				categoryId: z.uuid().optional(),
				basePriceMinor: money.optional(),
				occasionIds: z.array(z.uuid()).max(20).optional(),
			}),
		)
		.mutation(async ({ ctx, input }) => {
			const caller = await requireRole(
				ctx.db,
				ctx.session,
				CATALOGUE_WRITE_ROLES,
			);
			return runService(() =>
				catalogueService.updateProduct(ctx.db, {
					...input,
					actorUserId: caller.userId,
				}),
			);
		}),

	setActive: authedProcedure
		.input(z.object({ productId: z.uuid(), active: z.boolean() }))
		.mutation(async ({ ctx, input }) => {
			const caller = await requireRole(
				ctx.db,
				ctx.session,
				CATALOGUE_WRITE_ROLES,
			);
			return runService(() =>
				catalogueService.setProductActive(ctx.db, {
					...input,
					actorUserId: caller.userId,
				}),
			);
		}),

	variants: router({
		create: authedProcedure
			.input(
				z.object({
					productId: z.uuid(),
					sku: z.string().trim().min(1).max(80),
					size: z.string().trim().max(30).nullable().optional(),
					colour: z.string().trim().max(50).nullable().optional(),
					priceOverrideMinor: money.nullable().optional(),
					costMinor: money.nullable().optional(),
				}),
			)
			.mutation(async ({ ctx, input }) => {
				const caller = await requireRole(
					ctx.db,
					ctx.session,
					CATALOGUE_WRITE_ROLES,
				);
				return runService(() =>
					catalogueService.createVariant(ctx.db, {
						...input,
						actorUserId: caller.userId,
					}),
				);
			}),

		update: authedProcedure
			.input(
				z.object({
					variantId: z.uuid(),
					sku: z.string().trim().min(1).max(80).optional(),
					size: z.string().trim().max(30).nullable().optional(),
					colour: z.string().trim().max(50).nullable().optional(),
					priceOverrideMinor: money.nullable().optional(),
					costMinor: money.nullable().optional(),
				}),
			)
			.mutation(async ({ ctx, input }) => {
				const caller = await requireRole(
					ctx.db,
					ctx.session,
					CATALOGUE_WRITE_ROLES,
				);
				return runService(() =>
					catalogueService.updateVariant(ctx.db, {
						...input,
						actorUserId: caller.userId,
					}),
				);
			}),

		setActive: authedProcedure
			.input(z.object({ variantId: z.uuid(), active: z.boolean() }))
			.mutation(async ({ ctx, input }) => {
				const caller = await requireRole(
					ctx.db,
					ctx.session,
					CATALOGUE_WRITE_ROLES,
				);
				return runService(() =>
					catalogueService.setVariantActive(ctx.db, {
						...input,
						actorUserId: caller.userId,
					}),
				);
			}),
	}),
});

/** Variant-wide settings that are not part of the product edit form. */
const variantsRouter = router({
	/** U-004: guarded QUANTITY <-> SERIALIZED switch, OWNER/MANAGER only. */
	setTrackingMode: authedProcedure
		.input(z.object({ variantId: z.uuid(), mode: trackingMode }))
		.mutation(async ({ ctx, input }) => {
			const caller = await requireRole(
				ctx.db,
				ctx.session,
				CATALOGUE_WRITE_ROLES,
			);
			return runService(() =>
				unitsService.setTrackingMode(ctx.db, {
					...input,
					actorUserId: caller.userId,
				}),
			);
		}),
});

const imagesRouter = router({
	add: authedProcedure
		.input(
			z.object({
				productId: z.uuid(),
				publicId: z.string().trim().min(1).max(300),
				secureUrl: z.url().max(1000),
				alt: z.string().trim().max(200).nullable().optional(),
				isPrimary: z.boolean().optional(),
			}),
		)
		.mutation(async ({ ctx, input }) => {
			const caller = await requireRole(
				ctx.db,
				ctx.session,
				CATALOGUE_WRITE_ROLES,
			);
			return runService(() =>
				catalogueService.addProductImage(ctx.db, {
					...input,
					actorUserId: caller.userId,
				}),
			);
		}),

	reorder: authedProcedure
		.input(
			z.object({
				productId: z.uuid(),
				imageIds: z.array(z.uuid()).max(50),
			}),
		)
		.mutation(async ({ ctx, input }) => {
			const caller = await requireRole(
				ctx.db,
				ctx.session,
				CATALOGUE_WRITE_ROLES,
			);
			return runService(() =>
				catalogueService.reorderProductImages(ctx.db, {
					...input,
					actorUserId: caller.userId,
				}),
			);
		}),

	remove: authedProcedure
		.input(imageIdInput)
		.mutation(async ({ ctx, input }) => {
			const caller = await requireRole(
				ctx.db,
				ctx.session,
				CATALOGUE_WRITE_ROLES,
			);
			return runService(() =>
				catalogueService.removeProductImage(ctx.db, {
					...input,
					actorUserId: caller.userId,
				}),
			);
		}),

	setPrimary: authedProcedure
		.input(imageIdInput)
		.mutation(async ({ ctx, input }) => {
			const caller = await requireRole(
				ctx.db,
				ctx.session,
				CATALOGUE_WRITE_ROLES,
			);
			return runService(() =>
				catalogueService.setPrimaryProductImage(ctx.db, {
					...input,
					actorUserId: caller.userId,
				}),
			);
		}),
});

const categoriesRouter = router({
	list: authedProcedure.query(async ({ ctx }) => {
		await requireRole(ctx.db, ctx.session, CATALOGUE_READ_ROLES);
		return await catalogueService.listCategoriesAdmin(ctx.db);
	}),

	create: authedProcedure
		.input(
			z.object({
				name: z.string().trim().min(1).max(120),
				slug: z.string().trim().min(1).max(120),
				description: optionalText,
				parentId: z.uuid().nullable().optional(),
			}),
		)
		.mutation(async ({ ctx, input }) => {
			const caller = await requireRole(
				ctx.db,
				ctx.session,
				CATALOGUE_WRITE_ROLES,
			);
			return runService(() =>
				catalogueService.createCategory(ctx.db, {
					...input,
					actorUserId: caller.userId,
				}),
			);
		}),

	update: authedProcedure
		.input(
			z.object({
				categoryId: z.uuid(),
				name: z.string().trim().min(1).max(120).optional(),
				slug: z.string().trim().min(1).max(120).optional(),
				description: optionalText,
				parentId: z.uuid().nullable().optional(),
			}),
		)
		.mutation(async ({ ctx, input }) => {
			const caller = await requireRole(
				ctx.db,
				ctx.session,
				CATALOGUE_WRITE_ROLES,
			);
			return runService(() =>
				catalogueService.updateCategory(ctx.db, {
					...input,
					actorUserId: caller.userId,
				}),
			);
		}),

	setActive: authedProcedure
		.input(z.object({ categoryId: z.uuid(), active: z.boolean() }))
		.mutation(async ({ ctx, input }) => {
			const caller = await requireRole(
				ctx.db,
				ctx.session,
				CATALOGUE_WRITE_ROLES,
			);
			return runService(() =>
				catalogueService.setCategoryActive(ctx.db, {
					...input,
					actorUserId: caller.userId,
				}),
			);
		}),
});

const occasionsRouter = router({
	list: authedProcedure.query(async ({ ctx }) => {
		await requireRole(ctx.db, ctx.session, CATALOGUE_READ_ROLES);
		return await catalogueService.listOccasionsAdmin(ctx.db);
	}),

	create: authedProcedure
		.input(
			z.object({
				name: z.string().trim().min(1).max(120),
				slug: z.string().trim().min(1).max(120),
				description: optionalText,
			}),
		)
		.mutation(async ({ ctx, input }) => {
			const caller = await requireRole(
				ctx.db,
				ctx.session,
				CATALOGUE_WRITE_ROLES,
			);
			return runService(() =>
				catalogueService.createOccasion(ctx.db, {
					...input,
					actorUserId: caller.userId,
				}),
			);
		}),

	update: authedProcedure
		.input(
			z.object({
				occasionId: z.uuid(),
				name: z.string().trim().min(1).max(120).optional(),
				slug: z.string().trim().min(1).max(120).optional(),
				description: optionalText,
			}),
		)
		.mutation(async ({ ctx, input }) => {
			const caller = await requireRole(
				ctx.db,
				ctx.session,
				CATALOGUE_WRITE_ROLES,
			);
			return runService(() =>
				catalogueService.updateOccasion(ctx.db, {
					...input,
					actorUserId: caller.userId,
				}),
			);
		}),

	setActive: authedProcedure
		.input(z.object({ occasionId: z.uuid(), active: z.boolean() }))
		.mutation(async ({ ctx, input }) => {
			const caller = await requireRole(
				ctx.db,
				ctx.session,
				CATALOGUE_WRITE_ROLES,
			);
			return runService(() =>
				catalogueService.setOccasionActive(ctx.db, {
					...input,
					actorUserId: caller.userId,
				}),
			);
		}),
});

const branchSettingsUpdate = z.object({
	branchId: z.uuid(),
	timezone: z.string().trim().min(1).max(80).optional(),
	openingTime: timeOfDay.optional(),
	closingTime: timeOfDay.optional(),
	closedWeekdays: z.array(z.number().int().min(0).max(6)).max(7).optional(),
	appointmentSlotMinutes: z.number().int().positive().max(240).optional(),
	fittingCapacity: z.number().int().positive().max(100).optional(),
	holdGraceMinutes: z.number().int().min(0).max(1440).optional(),
	pendingExpiryHours: z.number().int().positive().max(720).optional(),
	requiresReservationConfirmation: z.boolean().optional(),
	maxDiscountPercent: z.number().int().min(0).max(100).optional(),
	onlineSaleHoldMinutes: z.number().int().positive().max(1440).optional(),
});

const branchesRouter = router({
	list: authedProcedure.query(async ({ ctx }) => {
		await requireRole(ctx.db, ctx.session, BRANCH_ADMIN_ROLES);
		return await branchesService.listBranches(ctx.db);
	}),

	create: authedProcedure
		.input(
			z.object({
				name: z.string().trim().min(1).max(120),
				address: z.string().trim().max(300).nullable().optional(),
				phone: z.string().trim().max(30).nullable().optional(),
				active: z.boolean().optional(),
			}),
		)
		.mutation(async ({ ctx, input }) => {
			const caller = await requireRole(ctx.db, ctx.session, OWNER_ONLY);
			return runService(() =>
				branchesService.createBranch(ctx.db, {
					...input,
					actorUserId: caller.userId,
				}),
			);
		}),

	update: authedProcedure
		.input(
			z.object({
				branchId: z.uuid(),
				name: z.string().trim().min(1).max(120).optional(),
				address: z.string().trim().max(300).nullable().optional(),
				phone: z.string().trim().max(30).nullable().optional(),
				active: z.boolean().optional(),
			}),
		)
		.mutation(async ({ ctx, input }) => {
			const caller = await requireRole(
				ctx.db,
				ctx.session,
				BRANCH_ADMIN_ROLES,
				input.branchId,
			);
			return runService(() =>
				branchesService.updateBranch(ctx.db, {
					...input,
					actorUserId: caller.userId,
				}),
			);
		}),

	getSettings: authedProcedure
		.input(z.object({ branchId: z.uuid() }))
		.query(async ({ ctx, input }) => {
			await requireRole(
				ctx.db,
				ctx.session,
				SETTINGS_READ_ROLES,
				input.branchId,
			);
			return runService(() =>
				branchesService.getBranchSettings(ctx.db, input.branchId),
			);
		}),

	updateSettings: authedProcedure
		.input(branchSettingsUpdate)
		.mutation(async ({ ctx, input }) => {
			const caller = await requireRole(ctx.db, ctx.session, OWNER_ONLY);
			return runService(() =>
				branchesService.updateBranchSettings(ctx.db, {
					...input,
					actorUserId: caller.userId,
				}),
			);
		}),
});

const loyaltyRouter = router({
	list: authedProcedure.query(async ({ ctx }) => {
		await requireRole(ctx.db, ctx.session, OWNER_ONLY);
		return await loyaltyRulesService.listLoyaltyRules(ctx.db);
	}),

	create: authedProcedure
		.input(
			z.object({
				earnRatePointsPerHundred: z.number().int().positive().max(1000),
				redeemValueMinorPerPoint: z.number().int().positive().max(1_000_000),
				minRedeemPoints: z.number().int().min(0).max(1_000_000),
				maxRedeemPercent: z.number().int().min(0).max(100),
				effectiveFrom: z.coerce.date(),
				effectiveTo: z.coerce.date().nullable().optional(),
			}),
		)
		.mutation(async ({ ctx, input }) => {
			const caller = await requireRole(ctx.db, ctx.session, OWNER_ONLY);
			return runService(() =>
				loyaltyRulesService.createLoyaltyRule(ctx.db, {
					...input,
					actorUserId: caller.userId,
				}),
			);
		}),
});

const usersRouter = router({
	list: authedProcedure
		.input(
			z.object({
				search: z.string().trim().min(1).max(100).optional(),
				...pagination,
			}),
		)
		.query(async ({ ctx, input }) => {
			await requireRole(ctx.db, ctx.session, OWNER_ONLY);
			return await usersService.listUsers(ctx.db, input);
		}),

	assignRole: authedProcedure
		.input(
			z.object({
				userId: z.string().trim().min(1).max(200),
				role: staffRole,
				branchId: z.uuid().nullable().optional(),
			}),
		)
		.mutation(async ({ ctx, input }) => {
			const caller = await requireRole(ctx.db, ctx.session, OWNER_ONLY);
			return runService(() =>
				usersService.assignRole(ctx.db, {
					...input,
					actorUserId: caller.userId,
				}),
			);
		}),

	removeRole: authedProcedure
		.input(z.object({ userRoleId: z.uuid() }))
		.mutation(async ({ ctx, input }) => {
			const caller = await requireRole(ctx.db, ctx.session, OWNER_ONLY);
			return runService(() =>
				usersService.removeRole(ctx.db, {
					...input,
					actorUserId: caller.userId,
				}),
			);
		}),
});

const customersRouter = router({
	list: authedProcedure
		.input(
			z.object({
				search: z.string().trim().min(1).max(100).optional(),
				...pagination,
			}),
		)
		.query(async ({ ctx, input }) => {
			await requireRole(ctx.db, ctx.session, CUSTOMER_DIRECTORY_ROLES);
			return await customersService.listCustomers(ctx.db, input);
		}),

	get: authedProcedure
		.input(z.object({ customerProfileId: z.uuid() }))
		.query(async ({ ctx, input }) => {
			await requireRole(ctx.db, ctx.session, CUSTOMER_DIRECTORY_ROLES);
			return runService(() =>
				customersService.getCustomer(ctx.db, input.customerProfileId),
			);
		}),
});

const stockNotificationsRouter = router({
	list: authedProcedure
		.input(z.object({ ...pagination }))
		.query(async ({ ctx, input }) => {
			await requireRole(ctx.db, ctx.session, CUSTOMER_DIRECTORY_ROLES);
			return await stockNotificationsService.listStockNotificationRequests(
				ctx.db,
				input,
			);
		}),
});

/**
 * Resolve the branch scope of a report: an explicit branch must be one the
 * caller can access; without one, branch-scoped managers only see their own.
 */
async function reportBranchIds(
	ctx: Context,
	roles: readonly StaffRole[],
	branchId?: string,
): Promise<string[] | undefined> {
	const caller = await requireRole(ctx.db, ctx.session, roles, branchId);
	if (branchId) {
		return [branchId];
	}
	const scope = branchScopeFor(caller, roles);
	return scope === "all" ? undefined : scope;
}

const reportsRouter = router({
	salesSummary: authedProcedure
		.input(dateRange.extend({ branchId: z.uuid().optional() }))
		.query(async ({ ctx, input }) => {
			const branchIds = await reportBranchIds(
				ctx,
				REPORT_ROLES,
				input.branchId,
			);
			return await reportsService.salesSummary(ctx.db, {
				from: input.from,
				to: input.to,
				branchIds,
			});
		}),

	topProducts: authedProcedure
		.input(
			dateRange.extend({
				branchId: z.uuid().optional(),
				limit: z.number().int().min(1).max(50).default(10),
			}),
		)
		.query(async ({ ctx, input }) => {
			const branchIds = await reportBranchIds(
				ctx,
				REPORT_ROLES,
				input.branchId,
			);
			return await reportsService.topProducts(ctx.db, {
				from: input.from,
				to: input.to,
				branchIds,
				limit: input.limit,
			});
		}),

	outstanding: authedProcedure
		.input(z.object({ branchId: z.uuid().optional() }))
		.query(async ({ ctx, input }) => {
			const branchIds = await reportBranchIds(
				ctx,
				REPORT_ROLES,
				input.branchId,
			);
			return await reportsService.outstandingSales(ctx.db, { branchIds });
		}),

	reservationsByStatus: authedProcedure
		.input(dateRange.extend({ branchId: z.uuid().optional() }))
		.query(async ({ ctx, input }) => {
			const branchIds = await reportBranchIds(
				ctx,
				REPORT_ROLES,
				input.branchId,
			);
			return await reportsService.reservationsByStatus(ctx.db, {
				from: input.from,
				to: input.to,
				branchIds,
			});
		}),
});

const auditRouter = router({
	list: authedProcedure
		.input(
			z.object({
				entityType: z.string().trim().min(1).max(100).optional(),
				...pagination,
			}),
		)
		.query(async ({ ctx, input }) => {
			await requireRole(ctx.db, ctx.session, OWNER_ONLY);
			return await auditService.listAuditLogs(ctx.db, input);
		}),
});

/**
 * Serialized garment units. Reads and stock operations follow the inventory
 * roles (OWNER/MANAGER/INVENTORY) and are branch-scoped; switching a variant's
 * tracking mode is a catalogue change restricted to OWNER/MANAGER.
 */
const unitsRouter = router({
	list: authedProcedure
		.input(
			z.object({
				branchId: z.uuid().optional(),
				variantId: z.uuid().optional(),
				status: unitStatus.optional(),
				search: z.string().trim().min(1).max(100).optional(),
				...pagination,
			}),
		)
		.query(async ({ ctx, input }) => {
			const caller = input.branchId
				? await requireRole(
						ctx.db,
						ctx.session,
						INVENTORY_ROLES,
						input.branchId,
					)
				: await requireRole(ctx.db, ctx.session, INVENTORY_ROLES);
			return await unitsService.listUnits(ctx.db, {
				...input,
				branchIds: branchScopeFor(caller, INVENTORY_ROLES),
			});
		}),

	/** Receive units for a SERIALIZED variant (serials generated if omitted). */
	receive: authedProcedure
		.input(
			z.object({
				variantId: z.uuid(),
				branchId: z.uuid(),
				quantity: z.number().int().positive().max(1_000_000),
				serials: z
					.array(z.string().trim().min(1).max(120))
					.max(1_000)
					.optional(),
				manufacturerCodes: z
					.array(z.string().trim().max(120).nullable())
					.max(1_000)
					.optional(),
				reference: z.string().trim().min(1).max(120),
				note: z.string().trim().max(500).optional(),
			}),
		)
		.mutation(async ({ ctx, input }) => {
			const caller = await requireRole(
				ctx.db,
				ctx.session,
				INVENTORY_ROLES,
				input.branchId,
			);
			return runService(() =>
				inventoryService.receiveStock(ctx.db, {
					...input,
					actorUserId: caller.userId,
				}),
			);
		}),

	/** Write off an IN_STOCK unit as damaged; it can never be sold again. */
	damage: authedProcedure
		.input(
			z.object({
				unitId: z.uuid(),
				reason: z.string().trim().min(1).max(300),
			}),
		)
		.mutation(async ({ ctx, input }) => {
			const unit = await runService(() =>
				unitsService.getUnit(ctx.db, input.unitId),
			);
			const caller = await requireRole(
				ctx.db,
				ctx.session,
				INVENTORY_ROLES,
				unit.branchId,
			);
			return runService(() =>
				ctx.db.transaction((tx) =>
					unitsService.damageUnit(tx, {
						unitId: input.unitId,
						reason: input.reason,
						actorUserId: caller.userId,
					}),
				),
			);
		}),
});

/**
 * Staff administration (FR-14). Every procedure authorizes server-side with
 * `requireRole`; branch ids from the client are only ever checked against the
 * caller's database assignments.
 */
export const adminRouter = router({
	products: productsRouter,
	variants: variantsRouter,
	images: imagesRouter,
	categories: categoriesRouter,
	occasions: occasionsRouter,
	branches: branchesRouter,
	loyalty: loyaltyRouter,
	users: usersRouter,
	customers: customersRouter,
	stockNotifications: stockNotificationsRouter,
	reports: reportsRouter,
	audit: auditRouter,
	units: unitsRouter,
});
