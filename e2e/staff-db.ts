import { readFileSync } from "node:fs";
import { join } from "node:path";

import { Client } from "pg";

/**
 * E2E database helpers.
 *
 * The staff specs sign real users up against the running stack, so the setup
 * project has to grant their `user_roles` assignment directly in PostgreSQL.
 * DATABASE_URL resolution mirrors packages/api/src/test-helpers.ts: use the
 * environment when CI injects it, otherwise read the local env file.
 */
export function resolveDatabaseUrl(): string {
	if (process.env.DATABASE_URL) {
		return process.env.DATABASE_URL;
	}

	const candidates = [
		join(process.cwd(), "packages/db/.env"),
		join(process.cwd(), "apps/server/.env"),
	];
	for (const file of candidates) {
		try {
			const match = readFileSync(file, "utf8").match(/^DATABASE_URL=(.+)$/m);
			if (match?.[1]) {
				return match[1].trim();
			}
		} catch {
			// Try the next candidate.
		}
	}

	throw new Error(
		"DATABASE_URL is not set and no local .env file was found for the E2E setup",
	);
}

/**
 * Current `inventory.quantity_reserved` for one variant at one branch.
 *
 * Reservation specs use this to prove that booking, cancelling and completing
 * keep the reserved projection in sync (the staff inventory screen is asserted
 * separately where practical).
 */
export async function reservedQuantity(input: {
	sku: string;
	branchName: string;
}): Promise<number> {
	const client = new Client({ connectionString: resolveDatabaseUrl() });
	await client.connect();
	try {
		const result = await client.query<{ quantity_reserved: number }>(
			`SELECT i.quantity_reserved
			   FROM inventory i
			   JOIN product_variants v ON v.id = i.variant_id
			   JOIN branches b ON b.id = i.branch_id
			  WHERE v.sku = $1 AND b.name = $2`,
			[input.sku, input.branchName],
		);
		const value = result.rows[0]?.quantity_reserved;
		if (value === undefined) {
			throw new Error(
				`E2E: no inventory row for ${input.sku} at ${input.branchName}`,
			);
		}
		return value;
	} finally {
		await client.end();
	}
}

type StaffRole = "OWNER" | "MANAGER" | "INVENTORY" | "SALES";

/**
 * Assign a role for a seeded branch to the user with `email`.
 *
 * The setup signs the user up through Better Auth first, so this only writes
 * the `user_roles` row; it never creates auth users itself. The statement is
 * idempotent for repeated runs against the same database.
 */
export async function assignRoleByEmail(input: {
	email: string;
	role: StaffRole;
	branchName: string;
}): Promise<void> {
	const client = new Client({ connectionString: resolveDatabaseUrl() });
	await client.connect();
	try {
		const user = await client.query<{ id: string }>(
			'SELECT id FROM "user" WHERE email = $1',
			[input.email],
		);
		const userId = user.rows[0]?.id;
		if (!userId) {
			throw new Error(`E2E setup: no auth user found for ${input.email}`);
		}

		const branch = await client.query<{ id: string }>(
			"SELECT id FROM branches WHERE name = $1",
			[input.branchName],
		);
		const branchId = branch.rows[0]?.id;
		if (!branchId) {
			throw new Error(
				`E2E setup: seeded branch "${input.branchName}" was not found; run db:seed first`,
			);
		}

		await client.query(
			`INSERT INTO user_roles (user_id, role, branch_id)
			 VALUES ($1, $2, $3)
			 ON CONFLICT DO NOTHING`,
			[userId, input.role, branchId],
		);
	} finally {
		await client.end();
	}
}
