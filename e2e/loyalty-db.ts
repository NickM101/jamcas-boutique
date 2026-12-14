import { randomUUID } from "node:crypto";

import { Client } from "pg";

import { resolveDatabaseUrl } from "./staff-db";

/**
 * Loyalty E2E database helpers.
 *
 * The loyalty ledger is append-only and the dev database persists between
 * runs, so specs never delete entries: they read a snapshot before the flow
 * and assert deltas scoped to the sale reference / idempotency keys after it.
 * The customer identity is written by the setup project so specs can attach
 * the same profile at the POS and open its account page.
 */

/** Written by `staff.setup.ts`; gitignored with the rest of `e2e/.auth`. */
export const LOYALTY_CUSTOMER_IDENTITY_FILE = "e2e/.auth/loyalty-customer.json";

export type LoyaltyCustomerIdentity = {
	email: string;
	fullName: string;
	phone: string;
};

/** A per-run phone so the POS lookup never matches another run's customer. */
export function uniqueCustomerPhone(): string {
	const digits = randomUUID().replace(/\D/g, "").padEnd(8, "0").slice(0, 8);
	return `+2547${digits}`;
}

async function withClient<T>(fn: (client: Client) => Promise<T>): Promise<T> {
	const client = new Client({ connectionString: resolveDatabaseUrl() });
	await client.connect();
	try {
		return await fn(client);
	} finally {
		await client.end();
	}
}

export type ActiveLoyaltyRule = {
	id: string;
	earnRatePointsPerHundred: number;
	redeemValueMinorPerPoint: number;
	minRedeemPoints: number;
	maxRedeemPercent: number;
};

type LoyaltyRuleRow = {
	id: string;
	earn_rate_points_per_hundred: number;
	redeem_value_minor_per_point: number;
	min_redeem_points: number;
	max_redeem_percent: number;
};

const RULE_COLUMNS = `id, earn_rate_points_per_hundred, redeem_value_minor_per_point,
	        min_redeem_points, max_redeem_percent`;

function mapRule(row: LoyaltyRuleRow): ActiveLoyaltyRule {
	return {
		id: row.id,
		earnRatePointsPerHundred: row.earn_rate_points_per_hundred,
		redeemValueMinorPerPoint: row.redeem_value_minor_per_point,
		minRedeemPoints: row.min_redeem_points,
		maxRedeemPercent: row.max_redeem_percent,
	};
}

/**
 * The rule in force at `at`, mirroring `loyaltyService.getActiveRule`: the
 * latest rule whose window contains the instant, falling back to the latest
 * rule when no window matches.
 */
export async function activeLoyaltyRule(
	at: Date = new Date(),
): Promise<ActiveLoyaltyRule> {
	return await withClient(async (client) => {
		const current = await client.query<LoyaltyRuleRow>(
			`SELECT ${RULE_COLUMNS}
			   FROM loyalty_rules
			  WHERE effective_from <= $1
			    AND (effective_to IS NULL OR effective_to > $1)
			  ORDER BY effective_from DESC, created_at DESC
			  LIMIT 1`,
			[at],
		);
		let row = current.rows[0];
		if (!row) {
			const fallback = await client.query<LoyaltyRuleRow>(
				`SELECT ${RULE_COLUMNS}
				   FROM loyalty_rules
				  ORDER BY effective_from DESC, created_at DESC
				  LIMIT 1`,
			);
			row = fallback.rows[0];
		}
		if (!row) {
			throw new Error("E2E: no loyalty rule is configured; run db:seed first");
		}
		return mapRule(row);
	});
}

/**
 * Create or refresh the customer profile for the auth user with `email`.
 *
 * The setup project signs the user up through Better Auth first, so this only
 * writes the profile row (the reservation and checkout services do the same
 * upsert). It is idempotent and guarantees the POS lookup has a known phone
 * even if another spec rewrote it.
 */
export async function ensureCustomerProfile(
	identity: LoyaltyCustomerIdentity,
): Promise<{ profileId: string }> {
	return await withClient(async (client) => {
		const result = await client.query<{ id: string }>(
			`INSERT INTO customer_profiles (user_id, full_name, phone)
			 SELECT u.id, $2, $3 FROM "user" u WHERE u.email = $1
			 ON CONFLICT (user_id) DO UPDATE
			   SET full_name = EXCLUDED.full_name,
			       phone = EXCLUDED.phone,
			       updated_at = now()
			 RETURNING id`,
			[identity.email, identity.fullName, identity.phone],
		);
		const row = result.rows[0];
		if (!row) {
			throw new Error(`E2E: no auth user found for ${identity.email}`);
		}
		return { profileId: row.id };
	});
}

export type LoyaltySnapshot = {
	profileId: string;
	accountId: string | null;
	pointsBalance: number;
	transactionCount: number;
};

/**
 * Current loyalty projection for the profile with `phone`.
 *
 * `points_balance` is the account projection of the append-only ledger; the
 * transaction count helps prove a flow appended rows instead of rewriting
 * them.
 */
export async function loyaltySnapshotByPhone(
	phone: string,
): Promise<LoyaltySnapshot> {
	return await withClient(async (client) => {
		const result = await client.query<{
			profile_id: string;
			account_id: string | null;
			points_balance: number | null;
			transaction_count: string;
		}>(
			`SELECT p.id AS profile_id,
			        a.id AS account_id,
			        a.points_balance,
			        (SELECT count(*) FROM loyalty_transactions t
			          WHERE t.account_id = a.id) AS transaction_count
			   FROM customer_profiles p
			   LEFT JOIN loyalty_accounts a ON a.customer_profile_id = p.id
			  WHERE p.phone = $1
			  ORDER BY p.created_at DESC
			  LIMIT 1`,
			[phone],
		);
		const row = result.rows[0];
		if (!row) {
			throw new Error(`E2E: no customer profile found for phone ${phone}`);
		}
		return {
			profileId: row.profile_id,
			accountId: row.account_id,
			pointsBalance: row.points_balance ?? 0,
			transactionCount: Number(row.transaction_count),
		};
	});
}

export type LoyaltyLedgerEntry = {
	id: string;
	type: "EARN" | "REDEEM" | "EXPIRE" | "ADJUST" | "REVERSE";
	pointsDelta: number;
	balanceAfter: number;
	idempotencyKey: string;
	reason: string | null;
};

/** Ledger rows written for one sale, identified by the server-side keys. */
export async function loyaltyEntriesForSale(
	saleId: string,
): Promise<LoyaltyLedgerEntry[]> {
	return await withClient(async (client) => {
		const result = await client.query<{
			id: string;
			type: LoyaltyLedgerEntry["type"];
			points_delta: number;
			balance_after: number;
			idempotency_key: string;
			reason: string | null;
		}>(
			`SELECT id, type, points_delta, balance_after, idempotency_key, reason
			   FROM loyalty_transactions
			  WHERE sale_id = $1
			  ORDER BY created_at, id`,
			[saleId],
		);
		return result.rows.map((row) => ({
			id: row.id,
			type: row.type,
			pointsDelta: row.points_delta,
			balanceAfter: row.balance_after,
			idempotencyKey: row.idempotency_key,
			reason: row.reason,
		}));
	});
}
