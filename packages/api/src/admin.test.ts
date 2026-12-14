import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { auditLogs } from "@jamcas-boutique/db/schema/audit";
import { user } from "@jamcas-boutique/db/schema/auth";
import { userRoles } from "@jamcas-boutique/db/schema/branches";
import {
	categories,
	occasions,
	productVariants,
} from "@jamcas-boutique/db/schema/catalogue";
import { customerProfiles } from "@jamcas-boutique/db/schema/customers";
import { inventory } from "@jamcas-boutique/db/schema/inventory";
import {
	appointments,
	reservations,
} from "@jamcas-boutique/db/schema/reservations";
import { count, eq } from "drizzle-orm";
import {
	detectImageType,
	MAX_IMAGE_BYTES,
	validateImageUpload,
} from "./services/admin/images";
import { createPosSale } from "./services/sales";
import {
	createBranch,
	createBranchSettings,
	createCaller,
	createStaff,
	createTestDb,
	one,
	resetDatabase,
} from "./test-helpers";

const db = createTestDb();

afterAll(async () => {
	await resetDatabase(db);
	await db.$client.close();
});

beforeEach(async () => {
	await resetDatabase(db);
});

/** Branch, settings, one user per role and a category/occasion to hang products on. */
async function seedAdmin() {
	const branch = await createBranch(db, "Chuka Main");
	await createBranchSettings(db, branch.id);
	const secondBranch = await createBranch(db, "Chuka Annex");
	await createBranchSettings(db, secondBranch.id);

	const owner = await createStaff(db, { role: "OWNER", branchId: null });
	const manager = await createStaff(db, {
		role: "MANAGER",
		branchId: branch.id,
	});
	const sales = await createStaff(db, { role: "SALES", branchId: branch.id });
	const inventoryStaff = await createStaff(db, {
		role: "INVENTORY",
		branchId: branch.id,
	});

	const category = one(
		await db
			.insert(categories)
			.values({ name: "Dresses", slug: "dresses" })
			.returning(),
	);
	const occasion = one(
		await db
			.insert(occasions)
			.values({ name: "Wedding", slug: "wedding" })
			.returning(),
	);

	return {
		branch,
		secondBranch,
		owner,
		manager,
		sales,
		inventoryStaff,
		category,
		occasion,
	};
}

type Seed = Awaited<ReturnType<typeof seedAdmin>>;

function asOwner(seed: Seed) {
	return createCaller(db, seed.owner.session).admin;
}
function asManager(seed: Seed) {
	return createCaller(db, seed.manager.session).admin;
}
function asSales(seed: Seed) {
	return createCaller(db, seed.sales.session).admin;
}
function asInventory(seed: Seed) {
	return createCaller(db, seed.inventoryStaff.session).admin;
}

async function createProduct(
	seed: Seed,
	overrides: Partial<{
		styleNumber: string;
		slug: string;
		name: string;
		basePriceMinor: number;
		occasionIds: string[];
	}> = {},
) {
	return await asOwner(seed).products.create({
		styleNumber: overrides.styleNumber ?? `JB-${randomUUID().slice(0, 8)}`,
		slug: overrides.slug ?? `p-${randomUUID().slice(0, 8)}`,
		name: overrides.name ?? "Aurora Maxi Dress",
		description: "Flowing emerald maxi dress",
		categoryId: seed.category.id,
		basePriceMinor: overrides.basePriceMinor ?? 850_000,
		occasionIds: overrides.occasionIds,
	});
}

async function createCustomerProfile(
	name: string,
	options: { phone?: string; email?: string } = {},
) {
	const userId = `customer-${randomUUID()}`;
	await db.insert(user).values({
		id: userId,
		name,
		email: options.email ?? `${userId}@example.com`,
	});
	return one(
		await db
			.insert(customerProfiles)
			.values({ userId, fullName: name, phone: options.phone ?? null })
			.returning(),
	);
}

/** Variant with stock and a branch settings row, ready for a POS sale. */
async function createSellableVariant(
	seed: Seed,
	branchId: string,
	options: { priceMinor?: number } = {},
) {
	const product = await createProduct(seed, {
		basePriceMinor: options.priceMinor ?? 850_000,
	});
	const variant = one(
		await db
			.insert(productVariants)
			.values({
				productId: product.id,
				sku: `SKU-${randomUUID().slice(0, 8)}`,
				size: "M",
				colour: "Emerald",
			})
			.returning(),
	);
	await db.insert(inventory).values({
		variantId: variant.id,
		branchId,
		quantityOnHand: 10,
	});
	return { product, variant };
}

async function createReservation(
	customerProfileId: string,
	branchId: string,
	status: "PENDING" | "CONFIRMED" | "CANCELLED" | "COMPLETED" = "CONFIRMED",
) {
	const startAt = new Date("2026-12-15T09:00:00Z");
	const appointment = one(
		await db
			.insert(appointments)
			.values({
				branchId,
				customerProfileId,
				startAt,
				endAt: new Date("2026-12-15T09:45:00Z"),
			})
			.returning(),
	);
	return one(
		await db
			.insert(reservations)
			.values({
				reference: `RSV-${randomUUID().slice(0, 8)}`,
				appointmentId: appointment.id,
				customerProfileId,
				status,
			})
			.returning(),
	);
}

/* ------------------------------------------------------------------ */
/* Authorization                                                       */
/* ------------------------------------------------------------------ */

describe("admin authorization", () => {
	test("requires a session", async () => {
		const seed = await seedAdmin();

		await expect(
			createCaller(db).admin.products.list({}),
		).rejects.toMatchObject({ code: "UNAUTHORIZED" });
		await expect(createCaller(db).admin.branches.list()).rejects.toMatchObject({
			code: "UNAUTHORIZED",
		});
		expect(seed.branch.id).toBeTruthy();
	});

	test("SALES cannot read or write catalogue administration", async () => {
		const seed = await seedAdmin();

		await expect(asSales(seed).products.list({})).rejects.toMatchObject({
			code: "FORBIDDEN",
		});
		await expect(
			asSales(seed).products.create({
				styleNumber: "JB-X-1",
				name: "Nope",
				categoryId: seed.category.id,
				basePriceMinor: 100,
			}),
		).rejects.toMatchObject({ code: "FORBIDDEN" });
	});

	test("INVENTORY may read catalogue and settings but not write", async () => {
		const seed = await seedAdmin();

		expect(await asInventory(seed).products.list({})).toMatchObject({
			items: [],
			total: 0,
		});
		expect(await asInventory(seed).categories.list()).toHaveLength(1);
		expect(
			(
				await asInventory(seed).branches.getSettings({
					branchId: seed.branch.id,
				})
			).branchId,
		).toBe(seed.branch.id);

		await expect(
			asInventory(seed).products.create({
				styleNumber: "JB-X-2",
				name: "Nope",
				categoryId: seed.category.id,
				basePriceMinor: 100,
			}),
		).rejects.toMatchObject({ code: "FORBIDDEN" });
	});

	test("MANAGER manages catalogue but not roles, loyalty, branches or audit", async () => {
		const seed = await seedAdmin();
		const manager = asManager(seed);

		const product = await manager.products.create({
			styleNumber: "JB-M-1",
			name: "Manager Dress",
			categoryId: seed.category.id,
			basePriceMinor: 500_000,
		});
		expect(product.id).toBeTruthy();

		await expect(
			manager.users.assignRole({
				userId: seed.sales.userId,
				role: "SALES",
				branchId: seed.branch.id,
			}),
		).rejects.toMatchObject({ code: "FORBIDDEN" });
		await expect(
			manager.loyalty.create({
				earnRatePointsPerHundred: 1,
				redeemValueMinorPerPoint: 100,
				minRedeemPoints: 100,
				maxRedeemPercent: 50,
				effectiveFrom: new Date(),
			}),
		).rejects.toMatchObject({ code: "FORBIDDEN" });
		await expect(
			manager.branches.create({ name: "Manager Branch" }),
		).rejects.toMatchObject({ code: "FORBIDDEN" });
		await expect(manager.audit.list({})).rejects.toMatchObject({
			code: "FORBIDDEN",
		});
	});

	test("branch-scoped MANAGER cannot administer another branch", async () => {
		const seed = await seedAdmin();

		await expect(
			asManager(seed).branches.update({
				branchId: seed.secondBranch.id,
				name: "Renamed",
			}),
		).rejects.toMatchObject({ code: "FORBIDDEN" });
		await expect(
			asManager(seed).branches.getSettings({
				branchId: seed.secondBranch.id,
			}),
		).rejects.toMatchObject({ code: "FORBIDDEN" });
		expect(
			(await asManager(seed).branches.getSettings({ branchId: seed.branch.id }))
				.branchId,
		).toBe(seed.branch.id);
	});

	test("OWNER reaches every branch-scoped procedure", async () => {
		const seed = await seedAdmin();
		const owner = asOwner(seed);

		await owner.branches.update({
			branchId: seed.secondBranch.id,
			name: "Chuka Annex Renamed",
		});
		await owner.branches.updateSettings({
			branchId: seed.secondBranch.id,
			fittingCapacity: 3,
		});
		expect(await owner.audit.list({})).toMatchObject({ total: 2 });
	});
});

/* ------------------------------------------------------------------ */
/* Products and variants                                               */
/* ------------------------------------------------------------------ */

describe("admin products and variants", () => {
	test("creates a product with occasions and reads it back in detail", async () => {
		const seed = await seedAdmin();

		const product = await createProduct(seed, {
			occasionIds: [seed.occasion.id],
		});

		const detail = await asOwner(seed).products.get({ productId: product.id });
		expect(detail.name).toBe("Aurora Maxi Dress");
		expect(detail.category.slug).toBe("dresses");
		expect(detail.occasions.map((occasion) => occasion.id)).toEqual([
			seed.occasion.id,
		]);
		expect(detail.variants).toEqual([]);
		expect(detail.images).toEqual([]);
	});

	test("requires a category because the catalogue schema does", async () => {
		const seed = await seedAdmin();

		await expect(
			asOwner(seed).products.create({
				styleNumber: "JB-NO-CAT",
				name: "No Category",
				basePriceMinor: 100,
			}),
		).rejects.toMatchObject({ code: "BAD_REQUEST" });
	});

	test("rejects duplicate style numbers", async () => {
		const seed = await seedAdmin();
		await createProduct(seed, { styleNumber: "JB-DUP-1" });

		await expect(
			asOwner(seed).products.create({
				styleNumber: "JB-DUP-1",
				name: "Duplicate",
				categoryId: seed.category.id,
				basePriceMinor: 100,
			}),
		).rejects.toMatchObject({ code: "CONFLICT" });
	});

	test("derives a slug from the name and normalises an explicit one", async () => {
		const seed = await seedAdmin();

		const derived = await asOwner(seed).products.create({
			styleNumber: "JB-SLUG-1",
			name: "Chuka Wrap Dress",
			categoryId: seed.category.id,
			basePriceMinor: 100,
		});
		expect(derived.slug).toBe("chuka-wrap-dress");

		const explicit = await asOwner(seed).products.create({
			styleNumber: "JB-SLUG-2",
			slug: "Evening Gown!",
			name: "Evening Gown",
			categoryId: seed.category.id,
			basePriceMinor: 100,
		});
		expect(explicit.slug).toBe("evening-gown");
	});

	test("rejects a duplicate product slug with a friendly error", async () => {
		const seed = await seedAdmin();
		await createProduct(seed, { slug: "aurora-maxi-dress" });

		await expect(
			asOwner(seed).products.create({
				styleNumber: "JB-DUP-SLUG",
				slug: "aurora-maxi-dress",
				name: "Duplicate Slug",
				categoryId: seed.category.id,
				basePriceMinor: 100,
			}),
		).rejects.toMatchObject({
			code: "CONFLICT",
			message: "That slug is already in use. Choose another.",
		});
	});

	test("updates a product slug", async () => {
		const seed = await seedAdmin();
		const product = await createProduct(seed, { slug: "old-slug" });

		const updated = await asOwner(seed).products.update({
			productId: product.id,
			slug: "New Slug",
		});

		expect(updated.slug).toBe("new-slug");
	});

	test("lists inactive products, searches and paginates", async () => {
		const seed = await seedAdmin();
		const first = await createProduct(seed, {
			styleNumber: "JB-A-1",
			name: "Alpha Dress",
		});
		await createProduct(seed, { styleNumber: "JB-B-2", name: "Beta Dress" });
		await asOwner(seed).products.setActive({
			productId: first.id,
			active: false,
		});

		const all = await asOwner(seed).products.list({});
		expect(all.total).toBe(2);
		expect(all.items.map((product) => product.active).sort()).toEqual([
			false,
			true,
		]);

		const inactive = await asOwner(seed).products.list({ active: false });
		expect(inactive.items.map((product) => product.id)).toEqual([first.id]);

		const search = await asOwner(seed).products.list({ search: "JB-B-2" });
		expect(search.items).toHaveLength(1);

		const page = await asOwner(seed).products.list({ limit: 1, offset: 1 });
		expect(page.items).toHaveLength(1);
		expect(page.total).toBe(2);
	});

	test("updates a product and replaces its occasions", async () => {
		const seed = await seedAdmin();
		const secondOccasion = one(
			await db
				.insert(occasions)
				.values({ name: "Casual", slug: "casual" })
				.returning(),
		);
		const product = await createProduct(seed, {
			occasionIds: [seed.occasion.id],
		});

		const updated = await asOwner(seed).products.update({
			productId: product.id,
			name: "Renamed Dress",
			basePriceMinor: 990_000,
			occasionIds: [secondOccasion.id],
		});
		expect(updated.name).toBe("Renamed Dress");
		expect(updated.basePriceMinor).toBe(990_000);

		const detail = await asOwner(seed).products.get({ productId: product.id });
		expect(detail.occasions.map((occasion) => occasion.id)).toEqual([
			secondOccasion.id,
		]);
	});

	test("creates, updates and deactivates variants with a unique SKU", async () => {
		const seed = await seedAdmin();
		const product = await createProduct(seed);
		const variants = asOwner(seed).products.variants;

		const variant = await variants.create({
			productId: product.id,
			sku: "JB-M-EMR",
			size: "M",
			colour: "Emerald",
			costMinor: 300_000,
		});
		expect(variant.active).toBe(true);

		await expect(
			variants.create({ productId: product.id, sku: "JB-M-EMR" }),
		).rejects.toMatchObject({ code: "CONFLICT" });

		const updated = await variants.update({
			variantId: variant.id,
			priceOverrideMinor: 800_000,
		});
		expect(updated.priceOverrideMinor).toBe(800_000);
		expect(updated.sku).toBe("JB-M-EMR");

		const deactivated = await variants.setActive({
			variantId: variant.id,
			active: false,
		});
		expect(deactivated.active).toBe(false);
	});

	test("rejects a variant for an unknown product", async () => {
		const seed = await seedAdmin();

		await expect(
			asOwner(seed).products.variants.create({
				productId: "00000000-0000-4000-8000-000000000000",
				sku: "JB-ORPHAN",
			}),
		).rejects.toMatchObject({ code: "NOT_FOUND" });
	});
});

/* ------------------------------------------------------------------ */
/* Images                                                              */
/* ------------------------------------------------------------------ */

describe("admin product images", () => {
	test("keeps exactly one primary image, first image primary by default", async () => {
		const seed = await seedAdmin();
		const product = await createProduct(seed);
		const images = asOwner(seed).images;

		const first = await images.add({
			productId: product.id,
			publicId: "img-1",
			secureUrl: "https://example.com/1.jpg",
		});
		expect(first.isPrimary).toBe(true);
		expect(first.sortOrder).toBe(0);

		const second = await images.add({
			productId: product.id,
			publicId: "img-2",
			secureUrl: "https://example.com/2.jpg",
		});
		expect(second.isPrimary).toBe(false);
		expect(second.sortOrder).toBe(1);

		const third = await images.add({
			productId: product.id,
			publicId: "img-3",
			secureUrl: "https://example.com/3.jpg",
			isPrimary: true,
		});
		expect(third.isPrimary).toBe(true);

		const detail = await asOwner(seed).products.get({ productId: product.id });
		expect(detail.images.filter((item) => item.isPrimary)).toHaveLength(1);
		expect(detail.images.find((item) => item.isPrimary)?.id).toBe(third.id);
	});

	test("reorders images and requires the complete set", async () => {
		const seed = await seedAdmin();
		const product = await createProduct(seed);
		const images = asOwner(seed).images;
		const first = await images.add({
			productId: product.id,
			publicId: "img-a",
			secureUrl: "https://example.com/a.jpg",
		});
		const second = await images.add({
			productId: product.id,
			publicId: "img-b",
			secureUrl: "https://example.com/b.jpg",
		});

		const reordered = await images.reorder({
			productId: product.id,
			imageIds: [second.id, first.id],
		});
		expect(reordered.map((item) => item.id)).toEqual([second.id, first.id]);
		expect(reordered.map((item) => item.sortOrder)).toEqual([0, 1]);

		await expect(
			images.reorder({ productId: product.id, imageIds: [first.id] }),
		).rejects.toMatchObject({ code: "BAD_REQUEST" });
	});

	test("changes the primary image and promotes a replacement on removal", async () => {
		const seed = await seedAdmin();
		const product = await createProduct(seed);
		const images = asOwner(seed).images;
		const first = await images.add({
			productId: product.id,
			publicId: "img-x",
			secureUrl: "https://example.com/x.jpg",
		});
		const second = await images.add({
			productId: product.id,
			publicId: "img-y",
			secureUrl: "https://example.com/y.jpg",
		});

		await images.setPrimary({ imageId: second.id });
		let detail = await asOwner(seed).products.get({ productId: product.id });
		expect(detail.images.find((item) => item.isPrimary)?.id).toBe(second.id);

		const removed = await images.remove({ imageId: second.id });
		expect(removed.promotedPrimaryImageId).toBe(first.id);

		detail = await asOwner(seed).products.get({ productId: product.id });
		expect(detail.images).toHaveLength(1);
		expect(detail.images[0]?.isPrimary).toBe(true);
	});

	test("rejects duplicate public ids", async () => {
		const seed = await seedAdmin();
		const product = await createProduct(seed);
		await asOwner(seed).images.add({
			productId: product.id,
			publicId: "same-id",
			secureUrl: "https://example.com/1.jpg",
		});

		await expect(
			asOwner(seed).images.add({
				productId: product.id,
				publicId: "same-id",
				secureUrl: "https://example.com/2.jpg",
			}),
		).rejects.toMatchObject({ code: "CONFLICT" });
	});
});

/* ------------------------------------------------------------------ */
/* Categories and occasions                                            */
/* ------------------------------------------------------------------ */

describe("admin categories and occasions", () => {
	test("updates and deactivates a category that products still reference", async () => {
		const seed = await seedAdmin();
		const product = await createProduct(seed);
		const categoriesApi = asOwner(seed).categories;

		const updated = await categoriesApi.update({
			categoryId: seed.category.id,
			name: "Evening Dresses",
		});
		expect(updated.name).toBe("Evening Dresses");

		const deactivated = await categoriesApi.setActive({
			categoryId: seed.category.id,
			active: false,
		});
		expect(deactivated.active).toBe(false);

		// The product (and its historical reference) survives deactivation.
		const detail = await asOwner(seed).products.get({ productId: product.id });
		expect(detail.category.id).toBe(seed.category.id);
		// Admin list still includes it; the public list does not.
		expect(
			(await categoriesApi.list()).map((category) => category.active),
		).toContain(false);
		expect(
			await createCaller(db).catalogue.listCategories(),
		).not.toContainEqual(expect.objectContaining({ id: seed.category.id }));
	});

	test("creates and deactivates occasions", async () => {
		const seed = await seedAdmin();
		const occasionsApi = asOwner(seed).occasions;

		const created = await occasionsApi.create({
			name: "Graduation",
			slug: "graduation",
		});
		await expect(
			occasionsApi.create({ name: "Duplicate", slug: "graduation" }),
		).rejects.toMatchObject({ code: "CONFLICT" });

		const updated = await occasionsApi.update({
			occasionId: created.id,
			description: "Graduation outfits",
		});
		expect(updated.description).toBe("Graduation outfits");

		const deactivated = await occasionsApi.setActive({
			occasionId: created.id,
			active: false,
		});
		expect(deactivated.active).toBe(false);
		expect(
			(await createCaller(db).catalogue.listOccasions()).map(
				(occasion) => occasion.id,
			),
		).not.toContain(created.id);
	});
});

/* ------------------------------------------------------------------ */
/* Branches and settings                                               */
/* ------------------------------------------------------------------ */

describe("admin branches and settings", () => {
	test("OWNER creates a branch with default settings; list includes inactive", async () => {
		const seed = await seedAdmin();
		const owner = asOwner(seed);

		const created = await owner.branches.create({
			name: "Chuka Market",
			phone: "0700 000 000",
		});
		expect(created.settings.branchId).toBe(created.id);
		expect(created.settings.fittingCapacity).toBe(2);

		await owner.branches.update({ branchId: created.id, active: false });
		const list = await owner.branches.list();
		expect(list.map((branch) => branch.id)).toContain(created.id);
		expect(list.find((branch) => branch.id === created.id)?.active).toBe(false);
	});

	test("OWNER updates settings within the database checks", async () => {
		const seed = await seedAdmin();
		const owner = asOwner(seed);

		const updated = await owner.branches.updateSettings({
			branchId: seed.branch.id,
			openingTime: "08:00",
			closingTime: "19:00",
			fittingCapacity: 4,
			maxDiscountPercent: 25,
			onlineSaleHoldMinutes: 45,
			closedWeekdays: [0, 6],
		});
		expect(updated).toMatchObject({
			openingTime: "08:00:00",
			closingTime: "19:00:00",
			fittingCapacity: 4,
			maxDiscountPercent: 25,
			onlineSaleHoldMinutes: 45,
			closedWeekdays: [0, 6],
		});

		await expect(
			owner.branches.updateSettings({
				branchId: seed.branch.id,
				openingTime: "19:00",
				closingTime: "09:00",
			}),
		).rejects.toMatchObject({ code: "BAD_REQUEST" });
		await expect(
			owner.branches.updateSettings({
				branchId: seed.branch.id,
				maxDiscountPercent: 150,
			}),
		).rejects.toMatchObject({ code: "BAD_REQUEST" });
		await expect(
			owner.branches.updateSettings({
				branchId: seed.branch.id,
				fittingCapacity: 0,
			}),
		).rejects.toMatchObject({ code: "BAD_REQUEST" });
	});

	test("MANAGER cannot update settings", async () => {
		const seed = await seedAdmin();

		await expect(
			asManager(seed).branches.updateSettings({
				branchId: seed.branch.id,
				fittingCapacity: 5,
			}),
		).rejects.toMatchObject({ code: "FORBIDDEN" });
	});
});

/* ------------------------------------------------------------------ */
/* Loyalty rules                                                       */
/* ------------------------------------------------------------------ */

describe("admin loyalty rules", () => {
	test("appends effective-dated rules and never edits history", async () => {
		const seed = await seedAdmin();
		const loyalty = asOwner(seed).loyalty;

		const first = await loyalty.create({
			earnRatePointsPerHundred: 1,
			redeemValueMinorPerPoint: 100,
			minRedeemPoints: 100,
			maxRedeemPercent: 50,
			effectiveFrom: new Date("2026-01-01T00:00:00Z"),
		});
		const second = await loyalty.create({
			earnRatePointsPerHundred: 2,
			redeemValueMinorPerPoint: 150,
			minRedeemPoints: 200,
			maxRedeemPercent: 60,
			effectiveFrom: new Date("2026-06-01T00:00:00Z"),
		});

		const rules = await loyalty.list();
		expect(rules).toHaveLength(2);
		expect(rules[0]?.id).toBe(second.id);
		expect(rules.find((rule) => rule.id === first.id)).toMatchObject({
			earnRatePointsPerHundred: 1,
			redeemValueMinorPerPoint: 100,
			maxRedeemPercent: 50,
		});
	});

	test("rejects an effective window that ends before it starts", async () => {
		const seed = await seedAdmin();

		await expect(
			asOwner(seed).loyalty.create({
				earnRatePointsPerHundred: 1,
				redeemValueMinorPerPoint: 100,
				minRedeemPoints: 100,
				maxRedeemPercent: 50,
				effectiveFrom: new Date("2026-06-01T00:00:00Z"),
				effectiveTo: new Date("2026-01-01T00:00:00Z"),
			}),
		).rejects.toMatchObject({ code: "BAD_REQUEST" });
	});

	test("MANAGER cannot read or write loyalty rules", async () => {
		const seed = await seedAdmin();

		await expect(asManager(seed).loyalty.list()).rejects.toMatchObject({
			code: "FORBIDDEN",
		});
	});
});

/* ------------------------------------------------------------------ */
/* Users and roles                                                     */
/* ------------------------------------------------------------------ */

describe("admin users and roles", () => {
	test("lists Better Auth users with role assignments and branch names", async () => {
		const seed = await seedAdmin();

		const result = await asOwner(seed).users.list({});
		expect(result.total).toBe(4);

		const manager = result.items.find(
			(item) => item.id === seed.manager.userId,
		);
		expect(manager?.roles).toEqual([
			expect.objectContaining({
				role: "MANAGER",
				branchId: seed.branch.id,
				branchName: "Chuka Main",
			}),
		]);
		const owner = result.items.find((item) => item.id === seed.owner.userId);
		expect(owner?.roles[0]?.branchId).toBeNull();
		// Never expose credentials or sessions.
		expect(Object.keys(owner ?? {})).not.toContain("password");
	});

	test("assigns roles, requires a branch for non-owners and rejects duplicates", async () => {
		const seed = await seedAdmin();
		const users = asOwner(seed).users;

		const assigned = await users.assignRole({
			userId: seed.sales.userId,
			role: "MANAGER",
			branchId: seed.secondBranch.id,
		});
		expect(assigned.branchId).toBe(seed.secondBranch.id);

		await expect(
			users.assignRole({
				userId: seed.sales.userId,
				role: "MANAGER",
				branchId: seed.secondBranch.id,
			}),
		).rejects.toMatchObject({ code: "CONFLICT" });

		await expect(
			users.assignRole({ userId: seed.sales.userId, role: "SALES" }),
		).rejects.toMatchObject({ code: "BAD_REQUEST" });

		const globalOwner = await users.assignRole({
			userId: seed.sales.userId,
			role: "OWNER",
		});
		expect(globalOwner.branchId).toBeNull();
	});

	test("refuses to remove the last OWNER assignment", async () => {
		const seed = await seedAdmin();
		const users = asOwner(seed).users;

		const [ownerAssignment] = await db
			.select()
			.from(userRoles)
			.where(eq(userRoles.userId, seed.owner.userId));

		await expect(
			users.removeRole({ userRoleId: ownerAssignment?.id as string }),
		).rejects.toMatchObject({ code: "CONFLICT" });

		const secondOwner = await users.assignRole({
			userId: seed.manager.userId,
			role: "OWNER",
		});
		const removed = await users.removeRole({
			userRoleId: ownerAssignment?.id as string,
		});
		expect(removed.removedId).toBe(ownerAssignment?.id as string);

		// The remaining OWNER (the former manager) cannot remove themselves.
		await expect(
			createCaller(db, seed.manager.session).admin.users.removeRole({
				userRoleId: secondOwner.id,
			}),
		).rejects.toMatchObject({ code: "CONFLICT" });
	});

	test("MANAGER cannot list users or change roles", async () => {
		const seed = await seedAdmin();

		await expect(asManager(seed).users.list({})).rejects.toMatchObject({
			code: "FORBIDDEN",
		});
		await expect(
			asManager(seed).users.removeRole({
				userRoleId: "00000000-0000-4000-8000-000000000000",
			}),
		).rejects.toMatchObject({ code: "FORBIDDEN" });
	});
});

/* ------------------------------------------------------------------ */
/* Customer directory                                                  */
/* ------------------------------------------------------------------ */

describe("admin customer directory", () => {
	test("searches profiles and returns reservation and sale counts", async () => {
		const seed = await seedAdmin();
		const alice = await createCustomerProfile("Alice Wanjiru", {
			phone: "0712 345 678",
			email: "alice@example.com",
		});
		await createCustomerProfile("Bob Mwangi", { phone: "0799 000 111" });

		await createReservation(alice.id, seed.branch.id);
		const { variant } = await createSellableVariant(seed, seed.branch.id);
		await createPosSale(db, {
			branchId: seed.branch.id,
			idempotencyKey: `sale-${randomUUID()}`,
			items: [{ variantId: variant.id, quantity: 1 }],
			payments: [],
			customerProfileId: alice.id,
			actorUserId: seed.sales.userId,
		});

		const byName = await asOwner(seed).customers.list({ search: "Alice" });
		expect(byName.total).toBe(1);
		expect(byName.items[0]).toMatchObject({
			id: alice.id,
			reservationCount: 1,
			saleCount: 1,
		});

		const byPhone = await asOwner(seed).customers.list({ search: "0799" });
		expect(byPhone.items).toHaveLength(1);
		const byEmail = await asOwner(seed).customers.list({
			search: "alice@example.com",
		});
		expect(byEmail.items.map((item) => item.id)).toEqual([alice.id]);
	});

	test("returns a customer detail with counts and recent references", async () => {
		const seed = await seedAdmin();
		const alice = await createCustomerProfile("Alice Wanjiru");
		const reservation = await createReservation(alice.id, seed.branch.id);
		const { variant } = await createSellableVariant(seed, seed.branch.id);
		const sale = await createPosSale(db, {
			branchId: seed.branch.id,
			idempotencyKey: `sale-${randomUUID()}`,
			items: [{ variantId: variant.id, quantity: 1 }],
			payments: [],
			customerProfileId: alice.id,
			actorUserId: seed.sales.userId,
		});

		const detail = await asManager(seed).customers.get({
			customerProfileId: alice.id,
		});
		expect(detail.reservationCount).toBe(1);
		expect(detail.saleCount).toBe(1);
		expect(detail.recentReservations[0]?.reference).toBe(reservation.reference);
		expect(detail.recentSales[0]?.reference).toBe(sale.reference);
	});

	test("SALES cannot read the customer directory", async () => {
		const seed = await seedAdmin();

		await expect(asSales(seed).customers.list({})).rejects.toMatchObject({
			code: "FORBIDDEN",
		});
	});
});

/* ------------------------------------------------------------------ */
/* Reports                                                             */
/* ------------------------------------------------------------------ */

describe("admin reports", () => {
	const from = new Date(Date.now() - 24 * 60 * 60 * 1000);
	const to = new Date(Date.now() + 24 * 60 * 60 * 1000);

	async function seedSales() {
		const seed = await seedAdmin();
		const mainVariant = await createSellableVariant(seed, seed.branch.id, {
			priceMinor: 850_000,
		});
		const annexVariant = await createSellableVariant(
			seed,
			seed.secondBranch.id,
			{
				priceMinor: 400_000,
			},
		);

		const completed = await createPosSale(db, {
			branchId: seed.branch.id,
			idempotencyKey: `sale-${randomUUID()}`,
			items: [{ variantId: mainVariant.variant.id, quantity: 1 }],
			payments: [{ method: "CASH", amountMinor: 850_000 }],
			actorUserId: seed.sales.userId,
		});
		const pending = await createPosSale(db, {
			branchId: seed.secondBranch.id,
			idempotencyKey: `sale-${randomUUID()}`,
			items: [{ variantId: annexVariant.variant.id, quantity: 1 }],
			payments: [{ method: "MPESA", amountMinor: 100_000 }],
			actorUserId: seed.sales.userId,
		});

		return { seed, mainVariant, annexVariant, completed, pending };
	}

	test("aggregates settled sales by branch, channel and day", async () => {
		const { seed, completed } = await seedSales();
		expect(completed.status).toBe("COMPLETED");

		const summary = await asOwner(seed).reports.salesSummary({ from, to });
		expect(summary.totals).toEqual({
			saleCount: 1,
			grossMinor: 850_000,
			discountsMinor: 0,
			paidMinor: 850_000,
			outstandingMinor: 0,
		});
		expect(summary.byBranch).toHaveLength(1);
		expect(summary.byBranch[0]).toMatchObject({
			branchId: seed.branch.id,
			branchName: "Chuka Main",
			grossMinor: 850_000,
		});
		expect(summary.byChannel).toEqual([
			expect.objectContaining({ channel: "POS", paidMinor: 850_000 }),
		]);
		expect(summary.byDay).toHaveLength(1);

		const empty = await asOwner(seed).reports.salesSummary({
			from: new Date(Date.now() + 48 * 60 * 60 * 1000),
			to: new Date(Date.now() + 72 * 60 * 60 * 1000),
		});
		expect(empty.totals.saleCount).toBe(0);
	});

	test("lists top products by revenue", async () => {
		const { seed, mainVariant } = await seedSales();

		const top = await asOwner(seed).reports.topProducts({ from, to });
		expect(top).toHaveLength(1);
		expect(top[0]).toMatchObject({
			variantId: mainVariant.variant.id,
			quantitySold: 1,
			revenueMinor: 850_000,
		});
	});

	test("lists outstanding balances and scopes them to a manager's branch", async () => {
		const { seed, pending } = await seedSales();

		const ownerRows = await asOwner(seed).reports.outstanding({});
		expect(ownerRows.map((row) => row.id)).toContain(pending.id);
		expect(
			ownerRows.find((row) => row.id === pending.id)?.balanceDueMinor,
		).toBe(300_000);

		// The manager is assigned to the main branch only.
		const managerRows = await asManager(seed).reports.outstanding({});
		expect(managerRows.map((row) => row.id)).not.toContain(pending.id);

		await expect(
			asManager(seed).reports.outstanding({ branchId: seed.secondBranch.id }),
		).rejects.toMatchObject({ code: "FORBIDDEN" });
	});

	test("counts reservations by status in the range", async () => {
		const seed = await seedAdmin();
		const customer = await createCustomerProfile("Reservation Customer");
		await createReservation(customer.id, seed.branch.id, "CONFIRMED");
		await createReservation(customer.id, seed.branch.id, "PENDING");

		const rows = await asOwner(seed).reports.reservationsByStatus({ from, to });
		expect(
			Object.fromEntries(rows.map((row) => [row.status, row.total])),
		).toEqual({ CONFIRMED: 1, PENDING: 1 });
	});

	test("SALES cannot read reports", async () => {
		const seed = await seedAdmin();

		await expect(
			asSales(seed).reports.salesSummary({ from, to }),
		).rejects.toMatchObject({ code: "FORBIDDEN" });
	});
});

/* ------------------------------------------------------------------ */
/* Audit log                                                           */
/* ------------------------------------------------------------------ */

describe("admin audit log", () => {
	test("records admin mutations in the same transaction", async () => {
		const seed = await seedAdmin();
		const product = await createProduct(seed, { styleNumber: "JB-AUD-1" });

		const rows = await db
			.select()
			.from(auditLogs)
			.where(eq(auditLogs.entityId, product.id));
		expect(rows).toHaveLength(1);
		expect(rows[0]).toMatchObject({
			action: "product.create",
			entityType: "product",
			actorUserId: seed.owner.userId,
		});
		expect(rows[0]?.after).toMatchObject({ styleNumber: "JB-AUD-1" });
		expect(rows[0]?.before).toBeNull();
	});

	test("writes no audit row when the mutation rolls back", async () => {
		const seed = await seedAdmin();
		await createProduct(seed, { styleNumber: "JB-AUD-2" });
		const before = one(
			await db.select({ value: count() }).from(auditLogs),
		).value;

		await expect(
			asOwner(seed).products.create({
				styleNumber: "JB-AUD-2",
				name: "Duplicate",
				categoryId: seed.category.id,
				basePriceMinor: 100,
			}),
		).rejects.toMatchObject({ code: "CONFLICT" });

		const after = one(
			await db.select({ value: count() }).from(auditLogs),
		).value;
		expect(after).toBe(before);
	});

	test("is readable by OWNER with an entity filter", async () => {
		const seed = await seedAdmin();
		await createProduct(seed);
		await asOwner(seed).branches.update({
			branchId: seed.branch.id,
			name: "Renamed Branch",
		});

		const all = await asOwner(seed).audit.list({});
		expect(all.total).toBe(2);

		const productOnly = await asOwner(seed).audit.list({
			entityType: "product",
		});
		expect(productOnly.total).toBe(1);
		expect(productOnly.items[0]?.entityType).toBe("product");
	});
});

/* ------------------------------------------------------------------ */
/* Upload validation                                                   */
/* ------------------------------------------------------------------ */

describe("product image upload validation", () => {
	const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0]);
	const png = new Uint8Array([
		0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0,
	]);
	const webp = new Uint8Array([
		0x52, 0x49, 0x46, 0x46, 4, 0, 0, 0, 0x57, 0x45, 0x42, 0x50,
	]);

	test("detects accepted formats from magic bytes", () => {
		expect(detectImageType(jpeg)).toBe("image/jpeg");
		expect(detectImageType(png)).toBe("image/png");
		expect(detectImageType(webp)).toBe("image/webp");
		expect(detectImageType(new TextEncoder().encode("<html>"))).toBeNull();
		expect(detectImageType(new Uint8Array([0xff]))).toBeNull();
	});

	test("accepts matching type, size and content", () => {
		expect(
			validateImageUpload({
				bytes: jpeg,
				declaredType: "image/jpeg",
				size: jpeg.byteLength,
			}),
		).toBe("image/jpeg");
		expect(
			validateImageUpload({
				bytes: webp,
				declaredType: "image/webp",
				size: webp.byteLength,
			}),
		).toBe("image/webp");
	});

	test("rejects unsupported MIME types", () => {
		expect(() =>
			validateImageUpload({
				bytes: jpeg,
				declaredType: "image/gif",
				size: jpeg.byteLength,
			}),
		).toThrow("Only JPEG, PNG and WebP images are accepted");
	});

	test("rejects content that does not match the declared type", () => {
		expect(() =>
			validateImageUpload({
				bytes: jpeg,
				declaredType: "image/png",
				size: jpeg.byteLength,
			}),
		).toThrow("does not match its declared type");
	});

	test("rejects spoofed and empty files", () => {
		expect(() =>
			validateImageUpload({
				bytes: new TextEncoder().encode("not an image"),
				declaredType: "image/png",
				size: 12,
			}),
		).toThrow("not a JPEG, PNG or WebP image");
		expect(() =>
			validateImageUpload({
				bytes: new Uint8Array(),
				declaredType: "image/png",
				size: 0,
			}),
		).toThrow("empty");
	});

	test("rejects files over 5 MB", () => {
		expect(() =>
			validateImageUpload({
				bytes: png,
				declaredType: "image/png",
				size: MAX_IMAGE_BYTES + 1,
			}),
		).toThrow("at most 5 MB");
	});
});
