import { Client } from "pg";

import { resolveDatabaseUrl } from "./staff-db";

/**
 * Serialized garment unit E2E database helpers.
 *
 * The units spec follows one physical garment through receipt, sale, return
 * and transfer. Asserting the unit rows and their link tables directly in
 * PostgreSQL proves the UI did not merely render the right labels: the unit
 * status, its branch, the active holder and the inventory projection all have
 * to agree.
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

export type UnitSnapshot = {
	id: string;
	serial: string;
	sku: string;
	status: string;
	branchName: string;
	manufacturerCode: string | null;
};

const UNIT_COLUMNS = `u.id, u.serial, u.status, u.manufacturer_code,
	        v.sku, b.name AS branch_name`;

function mapUnit(row: {
	id: string;
	serial: string;
	status: string;
	manufacturer_code: string | null;
	sku: string;
	branch_name: string;
}): UnitSnapshot {
	return {
		id: row.id,
		serial: row.serial,
		sku: row.sku,
		status: row.status,
		branchName: row.branch_name,
		manufacturerCode: row.manufacturer_code,
	};
}

/** Every unit of one variant, ordered by serial. */
export async function unitsForSku(sku: string): Promise<UnitSnapshot[]> {
	return await withClient(async (client) => {
		const result = await client.query<{
			id: string;
			serial: string;
			status: string;
			manufacturer_code: string | null;
			sku: string;
			branch_name: string;
		}>(
			`SELECT ${UNIT_COLUMNS}
			   FROM garment_units u
			   JOIN product_variants v ON v.id = u.variant_id
			   JOIN branches b ON b.id = u.branch_id
			  WHERE v.sku = $1
			  ORDER BY u.serial`,
			[sku],
		);
		return result.rows.map(mapUnit);
	});
}

/** One unit by its boutique-wide serial. */
export async function unitBySerial(serial: string): Promise<UnitSnapshot> {
	return await withClient(async (client) => {
		const result = await client.query<{
			id: string;
			serial: string;
			status: string;
			manufacturer_code: string | null;
			sku: string;
			branch_name: string;
		}>(
			`SELECT ${UNIT_COLUMNS}
			   FROM garment_units u
			   JOIN product_variants v ON v.id = u.variant_id
			   JOIN branches b ON b.id = u.branch_id
			  WHERE u.serial = $1`,
			[serial],
		);
		const row = result.rows[0];
		if (!row) {
			throw new Error(`E2E: no garment unit found for serial ${serial}`);
		}
		return mapUnit(row);
	});
}

export type ReceiptMovementSnapshot = {
	quantityDelta: number;
	movementType: string;
	reasonCode: string | null;
	referenceType: string | null;
	referenceId: string | null;
};

/** Stock movements for one variant written against an external reference. */
export async function receiptMovements(input: {
	sku: string;
	referenceId: string;
}): Promise<ReceiptMovementSnapshot[]> {
	return await withClient(async (client) => {
		const result = await client.query<{
			quantity_delta: number;
			movement_type: string;
			reason_code: string | null;
			reference_type: string | null;
			reference_id: string | null;
		}>(
			`SELECT m.quantity_delta, m.movement_type, m.reason_code,
			        m.reference_type, m.reference_id
			   FROM stock_movements m
			   JOIN product_variants v ON v.id = m.variant_id
			  WHERE v.sku = $1 AND m.reference_id = $2
			  ORDER BY m.created_at`,
			[input.sku, input.referenceId],
		);
		return result.rows.map((row) => ({
			quantityDelta: row.quantity_delta,
			movementType: row.movement_type,
			reasonCode: row.reason_code,
			referenceType: row.reference_type,
			referenceId: row.reference_id,
		}));
	});
}

export type SaleItemSnapshot = {
	id: string;
	variantId: string;
	quantity: number;
};

/** The sale lines of one sale. */
export async function saleItemsForSale(
	saleId: string,
): Promise<SaleItemSnapshot[]> {
	return await withClient(async (client) => {
		const result = await client.query<{
			id: string;
			variant_id: string;
			quantity: number;
		}>(
			`SELECT id, variant_id, quantity
			   FROM sale_items
			  WHERE sale_id = $1
			  ORDER BY id`,
			[saleId],
		);
		return result.rows.map((row) => ({
			id: row.id,
			variantId: row.variant_id,
			quantity: row.quantity,
		}));
	});
}

export type SaleUnitLinkSnapshot = {
	saleItemId: string;
	unitId: string;
	serial: string;
	releasedAt: Date | null;
};

/** Every sale-to-unit link of one sale (active and released). */
export async function saleUnitLinks(
	saleReference: string,
): Promise<SaleUnitLinkSnapshot[]> {
	return await withClient(async (client) => {
		const result = await client.query<{
			sale_item_id: string;
			garment_unit_id: string;
			serial: string;
			released_at: Date | null;
		}>(
			`SELECT siu.sale_item_id, siu.garment_unit_id, u.serial, siu.released_at
			   FROM sale_item_units siu
			   JOIN garment_units u ON u.id = siu.garment_unit_id
			   JOIN sale_items si ON si.id = siu.sale_item_id
			   JOIN sales s ON s.id = si.sale_id
			  WHERE s.reference = $1
			  ORDER BY u.serial`,
			[saleReference],
		);
		return result.rows.map((row) => ({
			saleItemId: row.sale_item_id,
			unitId: row.garment_unit_id,
			serial: row.serial,
			releasedAt: row.released_at,
		}));
	});
}

export type ReturnUnitLinkSnapshot = {
	returnItemId: string;
	unitId: string;
	serial: string;
	releasedAt: Date | null;
};

/** Every return-to-unit link of one return. */
export async function returnUnitLinks(
	returnReference: string,
): Promise<ReturnUnitLinkSnapshot[]> {
	return await withClient(async (client) => {
		const result = await client.query<{
			return_item_id: string;
			garment_unit_id: string;
			serial: string;
			released_at: Date | null;
		}>(
			`SELECT riu.return_item_id, riu.garment_unit_id, u.serial, riu.released_at
			   FROM return_item_units riu
			   JOIN garment_units u ON u.id = riu.garment_unit_id
			   JOIN return_items ri ON ri.id = riu.return_item_id
			   JOIN returns r ON r.id = ri.return_id
			  WHERE r.reference = $1
			  ORDER BY u.serial`,
			[returnReference],
		);
		return result.rows.map((row) => ({
			returnItemId: row.return_item_id,
			unitId: row.garment_unit_id,
			serial: row.serial,
			releasedAt: row.released_at,
		}));
	});
}

export type TransferUnitLinkSnapshot = {
	transferItemId: string;
	unitId: string;
	serial: string;
	releasedAt: Date | null;
	transferStatus: string;
};

/** Every transfer-to-unit link of one transfer, with the transfer status. */
export async function transferUnitLinks(
	transferReference: string,
): Promise<TransferUnitLinkSnapshot[]> {
	return await withClient(async (client) => {
		const result = await client.query<{
			transfer_item_id: string;
			garment_unit_id: string;
			serial: string;
			released_at: Date | null;
			status: string;
		}>(
			`SELECT stiu.transfer_item_id, stiu.garment_unit_id, u.serial,
			        stiu.released_at, st.status
			   FROM stock_transfer_item_units stiu
			   JOIN garment_units u ON u.id = stiu.garment_unit_id
			   JOIN stock_transfer_items sti ON sti.id = stiu.transfer_item_id
			   JOIN stock_transfers st ON st.id = sti.transfer_id
			  WHERE st.reference = $1
			  ORDER BY u.serial`,
			[transferReference],
		);
		return result.rows.map((row) => ({
			transferItemId: row.transfer_item_id,
			unitId: row.garment_unit_id,
			serial: row.serial,
			releasedAt: row.released_at,
			transferStatus: row.status,
		}));
	});
}

/** Product id for a style number, used by the post-run deactivation. */
export async function productIdByStyleNumber(
	styleNumber: string,
): Promise<string | null> {
	return await withClient(async (client) => {
		const result = await client.query<{ id: string }>(
			"SELECT id FROM products WHERE style_number = $1",
			[styleNumber],
		);
		return result.rows[0]?.id ?? null;
	});
}
