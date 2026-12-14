import { Client } from "pg";

import { resolveDatabaseUrl } from "./staff-db";

/**
 * Returns/refunds E2E database helpers.
 *
 * The returns specs assert the server-side effects of the full lifecycle
 * (status, refunds, restock movements and the inventory projection) directly
 * in PostgreSQL, so a passing UI test cannot hide a missing or duplicated
 * restock. Money columns are bigint and come back from `pg` as strings; the
 * helpers convert them at the boundary.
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

export type ReturnItemSnapshot = {
	id: string;
	saleItemId: string;
	sku: string;
	quantity: number;
	condition: string;
	restock: boolean;
	unitRefundMinor: number;
	refundMinor: number;
};

export type ReturnRefundSnapshot = {
	id: string;
	method: string;
	status: string;
	amountMinor: number;
	provider: string | null;
	providerReference: string | null;
	paymentId: string | null;
};

/** One stock movement written for the return (reference_type = RETURN). */
export type ReturnMovementSnapshot = {
	movementType: string;
	reasonCode: string | null;
	quantityDelta: number;
	sku: string;
};

export type ReturnSnapshot = {
	id: string;
	reference: string;
	status: string;
	saleId: string;
	saleReference: string;
	branchName: string;
	items: ReturnItemSnapshot[];
	refunds: ReturnRefundSnapshot[];
	/** Restock/adjustment movements attributed to this return. */
	movements: ReturnMovementSnapshot[];
};

/** One return by its customer-facing reference, with items, refunds and movements. */
export async function returnByReference(
	reference: string,
): Promise<ReturnSnapshot> {
	return await withClient(async (client) => {
		const returnResult = await client.query<{
			id: string;
			reference: string;
			status: string;
			sale_id: string;
			sale_reference: string;
			branch_name: string;
		}>(
			`SELECT r.id, r.reference, r.status, r.sale_id,
			        s.reference AS sale_reference, b.name AS branch_name
			   FROM returns r
			   JOIN sales s ON s.id = r.sale_id
			   JOIN branches b ON b.id = r.branch_id
			  WHERE r.reference = $1`,
			[reference],
		);
		const row = returnResult.rows[0];
		if (!row) {
			throw new Error(`E2E: no return found for reference ${reference}`);
		}

		const itemsResult = await client.query<{
			id: string;
			sale_item_id: string;
			sku: string;
			quantity: number;
			condition: string;
			restock: boolean;
			unit_refund_minor: string;
			refund_minor: string;
		}>(
			`SELECT i.id, i.sale_item_id, v.sku, i.quantity, i.condition,
			        i.restock, i.unit_refund_minor, i.refund_minor
			   FROM return_items i
			   JOIN product_variants v ON v.id = i.variant_id
			  WHERE i.return_id = $1
			  ORDER BY v.sku`,
			[row.id],
		);
		const refundsResult = await client.query<{
			id: string;
			method: string;
			status: string;
			amount_minor: string;
			provider: string | null;
			provider_reference: string | null;
			payment_id: string | null;
		}>(
			`SELECT id, method, status, amount_minor, provider,
			        provider_reference, payment_id
			   FROM refunds
			  WHERE return_id = $1
			  ORDER BY created_at`,
			[row.id],
		);
		const movementsResult = await client.query<{
			movement_type: string;
			reason_code: string | null;
			quantity_delta: number;
			sku: string;
		}>(
			`SELECT m.movement_type, m.reason_code, m.quantity_delta, v.sku
			   FROM stock_movements m
			   JOIN product_variants v ON v.id = m.variant_id
			  WHERE m.reference_type = 'RETURN' AND m.reference_id = $1
			  ORDER BY m.created_at`,
			[row.id],
		);

		return {
			id: row.id,
			reference: row.reference,
			status: row.status,
			saleId: row.sale_id,
			saleReference: row.sale_reference,
			branchName: row.branch_name,
			items: itemsResult.rows.map((item) => ({
				id: item.id,
				saleItemId: item.sale_item_id,
				sku: item.sku,
				quantity: item.quantity,
				condition: item.condition,
				restock: item.restock,
				unitRefundMinor: Number(item.unit_refund_minor),
				refundMinor: Number(item.refund_minor),
			})),
			refunds: refundsResult.rows.map((refund) => ({
				id: refund.id,
				method: refund.method,
				status: refund.status,
				amountMinor: Number(refund.amount_minor),
				provider: refund.provider,
				providerReference: refund.provider_reference,
				paymentId: refund.payment_id,
			})),
			movements: movementsResult.rows.map((movement) => ({
				movementType: movement.movement_type,
				reasonCode: movement.reason_code,
				quantityDelta: movement.quantity_delta,
				sku: movement.sku,
			})),
		};
	});
}
