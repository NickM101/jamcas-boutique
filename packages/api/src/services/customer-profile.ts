import type { Database } from "@jamcas-boutique/db";
import { customerProfiles } from "@jamcas-boutique/db/schema/customers";
import { eq } from "drizzle-orm";

import type { Transaction } from "./inventory";

type QueryExecutor = Database | Transaction;

/**
 * The minimal customer profile is created lazily on the first customer action
 * (reservation, measurement, consent). These helpers keep that upsert in one
 * place so concurrent first writes cannot fail on the unique user id.
 */

export async function findCustomerProfile(
	executor: QueryExecutor,
	userId: string,
) {
	const [profile] = await executor
		.select()
		.from(customerProfiles)
		.where(eq(customerProfiles.userId, userId));
	return profile ?? null;
}

export async function getOrCreateCustomerProfile(
	executor: QueryExecutor,
	userId: string,
) {
	const existing = await findCustomerProfile(executor, userId);
	if (existing) {
		return existing;
	}

	const [created] = await executor
		.insert(customerProfiles)
		.values({ userId })
		.onConflictDoNothing({ target: customerProfiles.userId })
		.returning();
	if (created) {
		return created;
	}

	// Another request created the profile between the read and the insert.
	const profile = await findCustomerProfile(executor, userId);
	if (!profile) {
		throw new Error("Customer profile could not be stored");
	}
	return profile;
}
