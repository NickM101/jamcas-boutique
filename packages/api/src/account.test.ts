import { afterAll, beforeEach, describe, expect, test } from "bun:test";

import { customerProfiles } from "@jamcas-boutique/db/schema/customers";

import {
	createBranch,
	createCaller,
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

describe("account.me", () => {
	test("requires an authenticated session", async () => {
		const caller = createCaller(db);
		await expect(caller.account.me()).rejects.toMatchObject({
			code: "UNAUTHORIZED",
		});
	});

	test("returns branch roles and the customer profile", async () => {
		const branch = await createBranch(db, "Chuka Main");
		const { userId, session } = await createStaff(db, {
			role: "INVENTORY",
			branchId: branch.id,
		});
		await db.insert(customerProfiles).values({
			userId,
			fullName: "Amina Wanjiku",
			phone: "+254700000003",
		});

		const caller = createCaller(db, session);
		const result = await caller.account.me();

		expect(result.user.id).toBe(userId);
		expect(result.roles).toEqual([
			{ role: "INVENTORY", branchId: branch.id, branchName: "Chuka Main" },
		]);
		expect(result.customerProfile?.fullName).toBe("Amina Wanjiku");
		expect(result.customerProfile?.phone).toBe("+254700000003");
	});

	test("owner assignments span branches and have no branch name", async () => {
		const { session } = await createStaff(db, {
			role: "OWNER",
			branchId: null,
		});

		const caller = createCaller(db, session);
		const result = await caller.account.me();

		expect(result.roles).toEqual([
			{ role: "OWNER", branchId: null, branchName: null },
		]);
		expect(result.customerProfile).toBeNull();
	});
});
