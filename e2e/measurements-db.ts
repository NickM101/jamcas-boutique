import { readFileSync } from "node:fs";

import { Client } from "pg";

import {
	LOYALTY_CUSTOMER_IDENTITY_FILE,
	type LoyaltyCustomerIdentity,
} from "./loyalty-db";
import { resolveDatabaseUrl } from "./staff-db";

/**
 * Measurements / engagement E2E database helpers.
 *
 * Measurements are dated snapshots that accumulate in the persistent dev
 * database, so specs compare against a before snapshot instead of assuming an
 * empty history. Engagement events are hard-deleted when a customer opts out,
 * which the consent spec uses as a clean reset.
 */

async function withClient<T>(fn: (client: Client) => Promise<T>): Promise<T> {
	const client = new Client({ connectionString: resolveDatabaseUrl() });
	await client.connect();
	try {
		return await fn(client);
	} finally {
		await client.end();
	}
}

export function customerIdentity(): LoyaltyCustomerIdentity {
	return JSON.parse(
		readFileSync(LOYALTY_CUSTOMER_IDENTITY_FILE, "utf8"),
	) as LoyaltyCustomerIdentity;
}

export type CustomerProfileSnapshot = {
	id: string;
	engagementOptOut: boolean;
};

/** The customer profile the setup project created for the signed-in customer. */
export async function customerProfileByEmail(
	email: string,
): Promise<CustomerProfileSnapshot> {
	return await withClient(async (client) => {
		const result = await client.query<{
			id: string;
			engagement_opt_out: boolean;
		}>(
			`SELECT p.id, p.engagement_opt_out
			   FROM customer_profiles p
			   JOIN "user" u ON u.id = p.user_id
			  WHERE u.email = $1`,
			[email],
		);
		const row = result.rows[0];
		if (!row) {
			throw new Error(`E2E: no customer profile found for ${email}`);
		}
		return { id: row.id, engagementOptOut: row.engagement_opt_out };
	});
}

export type MeasurementSnapshot = {
	id: string;
	bustCm: number | null;
	waistCm: number | null;
	hipsCm: number | null;
	heightCm: number | null;
	notes: string | null;
	recordedAt: Date;
};

type MeasurementRow = {
	id: string;
	bust_cm: string | null;
	waist_cm: string | null;
	hips_cm: string | null;
	height_cm: string | null;
	notes: string | null;
	recorded_at: Date;
};

function toNumber(value: string | null): number | null {
	return value === null ? null : Number(value);
}

/** Every measurement snapshot for a profile, newest first (the API order). */
export async function measurementRows(
	customerProfileId: string,
): Promise<MeasurementSnapshot[]> {
	return await withClient(async (client) => {
		const result = await client.query<MeasurementRow>(
			`SELECT id, bust_cm, waist_cm, hips_cm, height_cm, notes, recorded_at
			   FROM customer_measurement_profiles
			  WHERE customer_profile_id = $1
			  ORDER BY recorded_at DESC, created_at DESC`,
			[customerProfileId],
		);
		return result.rows.map((row) => ({
			id: row.id,
			bustCm: toNumber(row.bust_cm),
			waistCm: toNumber(row.waist_cm),
			hipsCm: toNumber(row.hips_cm),
			heightCm: toNumber(row.height_cm),
			notes: row.notes,
			recordedAt: row.recorded_at,
		}));
	});
}

export type EventFilter = {
	eventType?: string;
	productId?: string;
};

/** Count the stored engagement events for a profile, optionally narrowed. */
export async function eventCount(input: {
	customerProfileId: string;
	eventType?: string;
	productId?: string;
}): Promise<number> {
	return await withClient(async (client) => {
		const conditions = ["customer_profile_id = $1"];
		const params: unknown[] = [input.customerProfileId];
		if (input.eventType) {
			params.push(input.eventType);
			conditions.push(`event_type = $${params.length}`);
		}
		if (input.productId) {
			params.push(input.productId);
			conditions.push(`product_id = $${params.length}`);
		}
		const result = await client.query<{ count: number }>(
			`SELECT count(*)::int AS count
			   FROM customer_events
			  WHERE ${conditions.join(" AND ")}`,
			params,
		);
		return result.rows[0]?.count ?? 0;
	});
}

/** Catalogue product id for a style number, e.g. JB-DR-001. */
export async function productIdByStyleNumber(
	styleNumber: string,
): Promise<string> {
	return await withClient(async (client) => {
		const result = await client.query<{ id: string }>(
			"SELECT id FROM products WHERE style_number = $1",
			[styleNumber],
		);
		const row = result.rows[0];
		if (!row) {
			throw new Error(`E2E: no product found for style ${styleNumber}`);
		}
		return row.id;
	});
}
