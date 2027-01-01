import { Client } from "pg";

import { resolveDatabaseUrl } from "./staff-db";

/**
 * Sales/POS E2E database helpers.
 *
 * The specs assert the server-side effects of a sale (status, payments,
 * stock movements and inventory projections) directly in PostgreSQL, so a
 * passing UI test cannot hide a missing or duplicated stock deduction.
 *
 * Money columns are bigint and come back from `pg` as strings; the helpers
 * convert them to numbers at the boundary.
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

export type InventorySnapshot = {
	onHand: number;
	reserved: number;
};

/** Current on-hand and reserved quantities for a variant at a branch. */
export async function inventorySnapshot(input: {
	sku: string;
	branchName: string;
}): Promise<InventorySnapshot> {
	return await withClient(async (client) => {
		const result = await client.query<{
			quantity_on_hand: number;
			quantity_reserved: number;
		}>(
			`SELECT i.quantity_on_hand, i.quantity_reserved
			   FROM inventory i
			   JOIN product_variants v ON v.id = i.variant_id
			   JOIN branches b ON b.id = i.branch_id
			  WHERE v.sku = $1 AND b.name = $2`,
			[input.sku, input.branchName],
		);
		const row = result.rows[0];
		if (!row) {
			throw new Error(
				`E2E: no inventory row for ${input.sku} at ${input.branchName}`,
			);
		}
		return {
			onHand: row.quantity_on_hand,
			reserved: row.quantity_reserved,
		};
	});
}

/**
 * Guarantee at least `minimum` available (on hand - reserved) units.
 *
 * The dev database persists between runs, so a sale spec would eventually
 * exhaust the seeded stock. The top-up is a single locked transaction and
 * records a RECEIPT stock movement, mirroring the "every inventory change is
 * traceable" rule instead of silently editing the projection.
 */
export async function ensureAvailableStock(input: {
	sku: string;
	branchName: string;
	minimum: number;
}): Promise<void> {
	await withClient(async (client) => {
		await client.query("BEGIN");
		try {
			const result = await client.query<{
				id: string;
				variant_id: string;
				branch_id: string;
				quantity_on_hand: number;
				quantity_reserved: number;
			}>(
				`SELECT i.id, i.variant_id, i.branch_id,
				        i.quantity_on_hand, i.quantity_reserved
				   FROM inventory i
				   JOIN product_variants v ON v.id = i.variant_id
				   JOIN branches b ON b.id = i.branch_id
				  WHERE v.sku = $1 AND b.name = $2
				  FOR UPDATE OF i`,
				[input.sku, input.branchName],
			);
			const row = result.rows[0];
			if (!row) {
				throw new Error(
					`E2E: no inventory row for ${input.sku} at ${input.branchName}`,
				);
			}

			const available = row.quantity_on_hand - row.quantity_reserved;
			const delta = input.minimum - available;
			if (delta > 0) {
				await client.query(
					"UPDATE inventory SET quantity_on_hand = quantity_on_hand + $1, updated_at = now() WHERE id = $2",
					[delta, row.id],
				);
				await client.query(
					`INSERT INTO stock_movements
					   (variant_id, branch_id, quantity_delta, movement_type,
					    reason_code, reference_type, note)
					 VALUES ($1, $2, $3, 'RECEIPT', 'E2E_SETUP', 'E2E', $4)`,
					[
						row.variant_id,
						row.branch_id,
						delta,
						`E2E stock top-up for ${input.sku}`,
					],
				);
			}
			await client.query("COMMIT");
		} catch (error) {
			await client.query("ROLLBACK");
			throw error;
		}
	});
}

/**
 * Make one branch lead the storefront's silent reservation branch choice.
 *
 * The product page reserves at the active branch with the most available
 * stock, so specs that assert staff-side effects at a specific branch must
 * keep that branch ahead of the others.
 */
export async function ensureLeadBranchStock(input: {
	sku: string;
	branchName: string;
}): Promise<void> {
	const rows = await withClient(async (client) => {
		const result = await client.query<{ name: string; available: number }>(
			`SELECT b.name,
			        GREATEST(0, i.quantity_on_hand - i.quantity_reserved) AS available
			   FROM inventory i
			   JOIN product_variants v ON v.id = i.variant_id
			   JOIN branches b ON b.id = i.branch_id
			  WHERE v.sku = $1 AND b.active = true`,
			[input.sku],
		);
		return result.rows.map((row) => ({
			name: row.name,
			available: Number(row.available),
		}));
	});

	const target = rows.find((row) => row.name === input.branchName);
	if (!target) {
		throw new Error(
			`E2E: no inventory row for ${input.sku} at ${input.branchName}`,
		);
	}
	const otherMax = Math.max(
		0,
		...rows
			.filter((row) => row.name !== input.branchName)
			.map((row) => row.available),
	);

	await ensureAvailableStock({
		...input,
		minimum: Math.max(target.available, otherMax + 2),
	});
}

export type SalePaymentSnapshot = {
	method: string;
	status: string;
	amountMinor: number;
	provider: string | null;
};

export type SaleMovementSnapshot = {
	quantityDelta: number;
	movementType: string;
	sku: string;
};

export type SaleSnapshot = {
	id: string;
	reference: string;
	status: string;
	channel: string;
	branchName: string;
	subtotalMinor: number;
	totalMinor: number;
	amountPaidMinor: number;
	balanceDueMinor: number;
	/** Priority fitting fee applied as tender to this sale (0 when none). */
	priorityCreditMinor: number;
	payments: SalePaymentSnapshot[];
	/** Stock movements written for this sale (reference_type = SALE). */
	saleMovements: SaleMovementSnapshot[];
};

type SaleRow = {
	id: string;
	reference: string;
	status: string;
	channel: string;
	branch_name: string;
	subtotal_minor: string;
	total_minor: string;
	amount_paid_minor: string;
	balance_due_minor: string;
	priority_credit_minor: string;
};

/** One sale by its customer-facing reference, with payments and movements. */
export async function saleByReference(
	reference: string,
): Promise<SaleSnapshot> {
	return await withClient(async (client) => {
		const saleResult = await client.query<SaleRow>(
			`SELECT s.id, s.reference, s.status, s.channel, b.name AS branch_name,
			        s.subtotal_minor, s.total_minor, s.amount_paid_minor,
			        s.balance_due_minor, s.priority_credit_minor
			   FROM sales s
			   JOIN branches b ON b.id = s.branch_id
			  WHERE s.reference = $1`,
			[reference],
		);
		const sale = saleResult.rows[0];
		if (!sale) {
			throw new Error(`E2E: no sale found for reference ${reference}`);
		}

		const [paymentsResult, movementsResult] = await Promise.all([
			client.query<{
				method: string;
				status: string;
				amount_minor: string;
				provider: string | null;
			}>(
				`SELECT method, status, amount_minor, provider
				   FROM payments
				  WHERE sale_id = $1
				  ORDER BY created_at`,
				[sale.id],
			),
			client.query<{
				quantity_delta: number;
				movement_type: string;
				sku: string;
			}>(
				`SELECT m.quantity_delta, m.movement_type, v.sku
				   FROM stock_movements m
				   JOIN product_variants v ON v.id = m.variant_id
				  WHERE m.reference_type = 'SALE' AND m.reference_id = $1
				  ORDER BY m.created_at`,
				[sale.id],
			),
		]);

		return {
			id: sale.id,
			reference: sale.reference,
			status: sale.status,
			channel: sale.channel,
			branchName: sale.branch_name,
			subtotalMinor: Number(sale.subtotal_minor),
			totalMinor: Number(sale.total_minor),
			amountPaidMinor: Number(sale.amount_paid_minor),
			balanceDueMinor: Number(sale.balance_due_minor),
			priorityCreditMinor: Number(sale.priority_credit_minor),
			payments: paymentsResult.rows.map((payment) => ({
				method: payment.method,
				status: payment.status,
				amountMinor: Number(payment.amount_minor),
				provider: payment.provider,
			})),
			saleMovements: movementsResult.rows.map((movement) => ({
				quantityDelta: movement.quantity_delta,
				movementType: movement.movement_type,
				sku: movement.sku,
			})),
		};
	});
}
