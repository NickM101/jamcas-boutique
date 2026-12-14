import { Client } from "pg";

import { resolveDatabaseUrl } from "./staff-db";

/**
 * Notification inbox E2E database helpers.
 *
 * The dev database persists and notifications accumulate, so specs never
 * assert absolute counts: they look rows up by the unique dedupe key written by
 * the originating business transaction (`RESERVATION_CONFIRMED:<id>`,
 * `SALE_PAID:<id>`, …) and scope UI assertions to the reservation/sale
 * reference. See packages/api/src/services/notifications.ts for the keys.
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

export type NotificationSnapshot = {
	id: string;
	recipientUserId: string;
	type: string;
	readAt: Date | null;
	dedupeKey: string;
	entityType: string | null;
	entityId: string | null;
};

type NotificationRow = {
	id: string;
	recipient_user_id: string;
	type: string;
	read_at: Date | null;
	dedupe_key: string;
	entity_type: string | null;
	entity_id: string | null;
};

const NOTIFICATION_COLUMNS = `id, recipient_user_id, type, read_at, dedupe_key,
	        entity_type, entity_id`;

function mapNotification(row: NotificationRow): NotificationSnapshot {
	return {
		id: row.id,
		recipientUserId: row.recipient_user_id,
		type: row.type,
		readAt: row.read_at,
		dedupeKey: row.dedupe_key,
		entityType: row.entity_type,
		entityId: row.entity_id,
	};
}

/** Reservation id behind a customer-facing `RSV-…` reference. */
export async function reservationIdByReference(
	reference: string,
): Promise<string> {
	return await withClient(async (client) => {
		const result = await client.query<{ id: string }>(
			"SELECT id FROM reservations WHERE reference = $1",
			[reference],
		);
		const id = result.rows[0]?.id;
		if (!id) {
			throw new Error(`E2E: no reservation found for reference ${reference}`);
		}
		return id;
	});
}

/**
 * One inbox row by its globally unique dedupe key, or null when the business
 * transaction did not notify.
 */
export async function notificationByDedupeKey(
	dedupeKey: string,
): Promise<NotificationSnapshot | null> {
	return await withClient(async (client) => {
		const result = await client.query<NotificationRow>(
			`SELECT ${NOTIFICATION_COLUMNS} FROM notifications WHERE dedupe_key = $1`,
			[dedupeKey],
		);
		const row = result.rows[0];
		return row ? mapNotification(row) : null;
	});
}

/** Every notice recorded for one entity, e.g. all notices of a reservation. */
export async function notificationsForEntity(
	entityType: string,
	entityId: string,
): Promise<NotificationSnapshot[]> {
	return await withClient(async (client) => {
		const result = await client.query<NotificationRow>(
			`SELECT ${NOTIFICATION_COLUMNS}
			   FROM notifications
			  WHERE entity_type = $1 AND entity_id = $2
			  ORDER BY created_at, id`,
			[entityType, entityId],
		);
		return result.rows.map(mapNotification);
	});
}
