import { defineRelationsPart, sql } from "drizzle-orm";
import {
	check,
	index,
	integer,
	pgEnum,
	pgTable,
	text,
	timestamp,
} from "drizzle-orm/pg-core";

import { user } from "./auth";
import { primaryId } from "./columns";

/**
 * Notification kinds (N-002, FR-16). Customer-facing events and staff notices
 * share one enum so the inbox can render a single list.
 */
export const notificationType = pgEnum("notification_type", [
	"RESERVATION_CONFIRMED",
	"RESERVATION_READY",
	"RESERVATION_CANCELLED",
	"RESERVATION_COMPLETED",
	"RESERVATION_EXPIRED",
	"RESERVATION_NO_SHOW",
	"SALE_PAID",
	"SALE_COMPLETED",
	"PAYMENT_RECEIVED",
	"APPOINTMENT_REMINDER",
	"STAFF_NEW_RESERVATION",
	"STAFF_NEW_ONLINE_SALE",
]);

/** External delivery lifecycle (N-001, N-003). The inbox row always exists. */
export const notificationDeliveryStatus = pgEnum(
	"notification_delivery_status",
	["PENDING", "SENT", "FAILED", "SKIPPED"],
);

/**
 * Persisted notification for one recipient (N-001).
 *
 * `dedupe_key` is globally unique: a retried business operation or dispatch
 * can never create a second row for the same event. Delivery is asynchronous;
 * the dispatcher owns `delivery_status`, `delivery_attempts`, `sent_at` and
 * `delivery_error`, while the recipient owns `read_at`.
 */
export const notifications = pgTable(
	"notifications",
	{
		id: primaryId(),
		recipientUserId: text("recipient_user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		type: notificationType("type").notNull(),
		title: text("title").notNull(),
		body: text("body").notNull(),
		entityType: text("entity_type"),
		entityId: text("entity_id"),
		readAt: timestamp("read_at", { withTimezone: true }),
		deliveryStatus: notificationDeliveryStatus("delivery_status")
			.notNull()
			.default("PENDING"),
		deliveryAttempts: integer("delivery_attempts").notNull().default(0),
		sentAt: timestamp("sent_at", { withTimezone: true }),
		deliveryError: text("delivery_error"),
		dedupeKey: text("dedupe_key").notNull().unique(),
		createdAt: timestamp("created_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
	},
	(table) => [
		check(
			"notifications_delivery_attempts_check",
			sql`${table.deliveryAttempts} >= 0`,
		),
		index("notifications_recipient_created_idx").on(
			table.recipientUserId,
			table.createdAt,
		),
		index("notifications_delivery_status_created_idx").on(
			table.deliveryStatus,
			table.createdAt,
		),
		index("notifications_entity_idx").on(table.entityType, table.entityId),
	],
);

export const notificationRelations = defineRelationsPart(
	{ notifications, user },
	(r) => ({
		notifications: {
			recipient: r.one.user({
				from: r.notifications.recipientUserId,
				to: r.user.id,
			}),
		},
	}),
);
