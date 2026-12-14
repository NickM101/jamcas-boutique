import { Client } from "pg";

import { resolveDatabaseUrl } from "./staff-db";

/**
 * Priority reservation E2E database helpers.
 *
 * The specs assert the server-side effects of a paid priority fee (payment
 * status, fee lifecycle, stock release and conversion credit) directly in
 * PostgreSQL, so a passing UI test cannot hide a duplicated refund, a double
 * release or a fee credited twice.
 *
 * Money columns are bigint and come back from `pg` as strings; the helpers
 * convert them to numbers at the boundary.
 */

/** Seeded priority fitting fee (KES 200), shared by the specs' assertions. */
export const PRIORITY_FEE_MINOR = 20_000;

async function withClient<T>(fn: (client: Client) => Promise<T>): Promise<T> {
	const client = new Client({ connectionString: resolveDatabaseUrl() });
	await client.connect();
	try {
		return await fn(client);
	} finally {
		await client.end();
	}
}

export type ReservationPaymentSnapshot = {
	id: string;
	status: string;
	amountMinor: number;
	paidAt: Date | null;
	refundedAt: Date | null;
	creditedAt: Date | null;
	refundReference: string | null;
};

export type ReservationAllocationSnapshot = {
	id: string;
	quantity: number;
	releasedAt: Date | null;
};

export type ReservationPrioritySnapshot = {
	id: string;
	reference: string;
	status: string;
	priorityFeeStatus: string;
	priorityFeeMinor: number;
	branchName: string;
	appointmentStartAt: Date;
	payments: ReservationPaymentSnapshot[];
	itemStatuses: string[];
	allocations: ReservationAllocationSnapshot[];
	history: Array<{
		fromStatus: string | null;
		toStatus: string;
		reason: string | null;
	}>;
};

/**
 * One reservation by its customer-facing reference, with everything the
 * priority specs assert: the fee lifecycle, its provider payments, the held
 * allocations and the append-only status history.
 */
export async function reservationPriorityByReference(
	reference: string,
): Promise<ReservationPrioritySnapshot> {
	return await withClient(async (client) => {
		const reservationResult = await client.query<{
			id: string;
			reference: string;
			status: string;
			priority_fee_status: string;
			priority_fee_minor: string;
			branch_name: string;
			start_at: Date;
		}>(
			`SELECT r.id, r.reference, r.status, r.priority_fee_status,
			        r.priority_fee_minor, b.name AS branch_name, a.start_at
			   FROM reservations r
			   JOIN appointments a ON a.id = r.appointment_id
			   JOIN branches b ON b.id = a.branch_id
			  WHERE r.reference = $1`,
			[reference],
		);
		const reservation = reservationResult.rows[0];
		if (!reservation) {
			throw new Error(`E2E: no reservation found for reference ${reference}`);
		}

		// One client runs queries sequentially; only tables with a timestamp
		// column order by it.
		const paymentsResult = await client.query<{
			id: string;
			status: string;
			amount_minor: string;
			paid_at: Date | null;
			refunded_at: Date | null;
			credited_at: Date | null;
			refund_reference: string | null;
		}>(
			`SELECT id, status, amount_minor, paid_at, refunded_at,
			        credited_at, refund_reference
			   FROM reservation_payments
			  WHERE reservation_id = $1
			  ORDER BY created_at, id`,
			[reservation.id],
		);
		const itemsResult = await client.query<{ status: string }>(
			`SELECT status FROM reservation_items
			  WHERE reservation_id = $1
			  ORDER BY id`,
			[reservation.id],
		);
		const allocationsResult = await client.query<{
			id: string;
			quantity: number;
			released_at: Date | null;
		}>(
			`SELECT al.id, al.quantity, al.released_at
			   FROM reservation_allocations al
			   JOIN reservation_items it ON it.id = al.reservation_item_id
			  WHERE it.reservation_id = $1
			  ORDER BY al.id`,
			[reservation.id],
		);
		const historyResult = await client.query<{
			from_status: string | null;
			to_status: string;
			reason: string | null;
		}>(
			`SELECT from_status, to_status, reason
			   FROM reservation_status_history
			  WHERE reservation_id = $1
			  ORDER BY created_at, id`,
			[reservation.id],
		);

		return {
			id: reservation.id,
			reference: reservation.reference,
			status: reservation.status,
			priorityFeeStatus: reservation.priority_fee_status,
			priorityFeeMinor: Number(reservation.priority_fee_minor),
			branchName: reservation.branch_name,
			appointmentStartAt: reservation.start_at,
			payments: paymentsResult.rows.map((payment) => ({
				id: payment.id,
				status: payment.status,
				amountMinor: Number(payment.amount_minor),
				paidAt: payment.paid_at,
				refundedAt: payment.refunded_at,
				creditedAt: payment.credited_at,
				refundReference: payment.refund_reference,
			})),
			itemStatuses: itemsResult.rows.map((item) => item.status),
			allocations: allocationsResult.rows.map((allocation) => ({
				id: allocation.id,
				quantity: allocation.quantity,
				releasedAt: allocation.released_at,
			})),
			history: historyResult.rows.map((entry) => ({
				fromStatus: entry.from_status,
				toStatus: entry.to_status,
				reason: entry.reason,
			})),
		};
	});
}
