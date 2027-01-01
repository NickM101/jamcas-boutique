import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { newsletterSubscribers } from "@jamcas-boutique/db/schema/marketing";

import { createCaller, createTestDb, resetDatabase } from "./test-helpers";

const db = createTestDb();
const caller = createCaller(db);

afterAll(async () => {
	await resetDatabase(db);
	await db.$client.close();
});

beforeEach(async () => {
	await resetDatabase(db);
});

describe("newsletter.subscribe", () => {
	test("stores a trimmed, lowercased address", async () => {
		await caller.newsletter.subscribe({ email: "  Ada@Example.COM " });

		const rows = await db.select().from(newsletterSubscribers);
		expect(rows).toHaveLength(1);
		expect(rows[0]?.email).toBe("ada@example.com");
	});

	test("is idempotent across casing", async () => {
		await caller.newsletter.subscribe({ email: "ada@example.com" });
		await caller.newsletter.subscribe({ email: "ADA@example.com" });

		expect(await db.select().from(newsletterSubscribers)).toHaveLength(1);
	});

	test("rejects an invalid address", async () => {
		await expect(
			caller.newsletter.subscribe({ email: "not-an-email" }),
		).rejects.toThrow();

		expect(await db.select().from(newsletterSubscribers)).toHaveLength(0);
	});
});
