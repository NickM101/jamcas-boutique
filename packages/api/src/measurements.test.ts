import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import {
	customerMeasurementProfiles,
	customerProfiles,
} from "@jamcas-boutique/db/schema/customers";
import { count, eq } from "drizzle-orm";

import {
	createBranch,
	createCaller,
	createCustomer,
	createStaff,
	createTestDb,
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

/** Assert the tRPC error code without importing the server internals. */
async function expectTrpcError(run: () => Promise<unknown>, code: string) {
	try {
		await run();
	} catch (error) {
		expect((error as { code?: string }).code).toBe(code);
		return;
	}
	throw new Error(`Expected a ${code} error`);
}

async function profileIdFor(userId: string) {
	const [profile] = await db
		.select({ id: customerProfiles.id })
		.from(customerProfiles)
		.where(eq(customerProfiles.userId, userId));
	if (!profile) {
		throw new Error("Customer profile not found");
	}
	return profile.id;
}

describe("customer measurement profiles", () => {
	test("creates, lists, updates and deletes the signed-in customer's history", async () => {
		const customer = await createCustomer(db);
		const caller = createCaller(db, customer.session);

		const created = await caller.measurements.create({
			bustCm: 92.5,
			waistCm: 74,
			unit: "IN",
			notes: "Fitting room 1",
		});
		expect(created.bustCm).toBe(92.5);
		expect(created.unit).toBe("IN");

		const history = await caller.measurements.me();
		expect(history).toHaveLength(1);
		expect(history[0]?.id).toBe(created.id);

		const updated = await caller.measurements.update({
			id: created.id,
			waistCm: 75,
			hipsCm: 101,
		});
		expect(updated.waistCm).toBe(75);
		expect(updated.hipsCm).toBe(101);
		expect(updated.bustCm).toBe(92.5);

		await caller.measurements.remove({ id: created.id });
		expect(await caller.measurements.me()).toHaveLength(0);
	});

	test("returns history newest first", async () => {
		const customer = await createCustomer(db);
		const caller = createCaller(db, customer.session);

		await caller.measurements.create({
			waistCm: 70,
			recordedAt: "2026-01-01T09:00:00+03:00",
		});
		const newest = await caller.measurements.create({
			waistCm: 72,
			recordedAt: "2026-06-01T09:00:00+03:00",
		});

		const history = await caller.measurements.me();
		expect(history[0]?.id).toBe(newest.id);
		expect(history[0]?.waistCm).toBe(72);
		expect(history).toHaveLength(2);
	});

	test("reports another customer's snapshot as NOT_FOUND", async () => {
		const owner = await createCustomer(db);
		const other = await createCustomer(db);
		const ownerCaller = createCaller(db, owner.session);
		const otherCaller = createCaller(db, other.session);

		const snapshot = await ownerCaller.measurements.create({ bustCm: 90 });

		await expectTrpcError(
			() => otherCaller.measurements.update({ id: snapshot.id, bustCm: 95 }),
			"NOT_FOUND",
		);
		await expectTrpcError(
			() => otherCaller.measurements.remove({ id: snapshot.id }),
			"NOT_FOUND",
		);

		// The owner's row is untouched.
		const history = await ownerCaller.measurements.me();
		expect(history[0]?.bustCm).toBe(90);
	});

	test("validates the range, half-centimetre steps and at least one value", async () => {
		const customer = await createCustomer(db);
		const caller = createCaller(db, customer.session);

		await expectTrpcError(() => caller.measurements.create({}), "BAD_REQUEST");
		await expectTrpcError(
			() => caller.measurements.create({ bustCm: 19 }),
			"BAD_REQUEST",
		);
		await expectTrpcError(
			() => caller.measurements.create({ bustCm: 301 }),
			"BAD_REQUEST",
		);
		await expectTrpcError(
			() => caller.measurements.create({ bustCm: 92.3 }),
			"BAD_REQUEST",
		);

		const accepted = await caller.measurements.create({ bustCm: 92.5 });
		await expectTrpcError(
			() => caller.measurements.update({ id: accepted.id, bustCm: null }),
			"BAD_REQUEST",
		);
	});

	test("OWNER and MANAGER may read a customer's history; SALES may not", async () => {
		const customer = await createCustomer(db);
		const caller = createCaller(db, customer.session);
		await caller.measurements.create({ waistCm: 71 });
		const customerProfileId = await profileIdFor(customer.userId);

		const owner = await createStaff(db, { role: "OWNER", branchId: null });
		const branch = await createBranch(db, "Chuka Main");
		const manager = await createStaff(db, {
			role: "MANAGER",
			branchId: branch.id,
		});
		const sales = await createStaff(db, { role: "SALES", branchId: branch.id });

		const ownerHistory = await createCaller(
			db,
			owner.session,
		).measurements.staffList({ customerProfileId });
		expect(ownerHistory).toHaveLength(1);

		const managerHistory = await createCaller(
			db,
			manager.session,
		).measurements.staffList({ customerProfileId });
		expect(managerHistory).toHaveLength(1);

		await expectTrpcError(
			() =>
				createCaller(db, sales.session).measurements.staffList({
					customerProfileId,
				}),
			"FORBIDDEN",
		);
	});

	test("deleting the customer profile cascades its measurements", async () => {
		const customer = await createCustomer(db);
		const caller = createCaller(db, customer.session);
		await caller.measurements.create({ hipsCm: 98 });
		const customerProfileId = await profileIdFor(customer.userId);

		await db
			.delete(customerProfiles)
			.where(eq(customerProfiles.id, customerProfileId));

		const [remaining] = await db
			.select({ total: count() })
			.from(customerMeasurementProfiles)
			.where(
				eq(customerMeasurementProfiles.customerProfileId, customerProfileId),
			);
		expect(remaining?.total).toBe(0);
	});
});
