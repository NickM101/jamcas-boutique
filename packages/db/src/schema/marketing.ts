import { sql } from "drizzle-orm";
import {
	check,
	foreignKey,
	pgTable,
	text,
	uniqueIndex,
	uuid,
} from "drizzle-orm/pg-core";

import { products } from "./catalogue";
import { primaryId, timestamps } from "./columns";

/**
 * Storefront newsletter signups. Emails are normalised to trimmed lowercase
 * before insert; the unique index is case-insensitive so one address cannot
 * subscribe twice with different casing.
 */
export const newsletterSubscribers = pgTable(
	"newsletter_subscribers",
	{
		id: primaryId(),
		email: text("email").notNull(),
		...timestamps(),
	},
	(table) => [
		uniqueIndex("newsletter_subscribers_email_key").on(
			sql`lower(${table.email})`,
		),
		check(
			"newsletter_subscribers_email_length_check",
			sql`char_length(${table.email}) <= 254`,
		),
		check(
			"newsletter_subscribers_email_format_check",
			sql`${table.email} ~ '^[^@[:space:]]+@[^@[:space:]]+\\.[^@[:space:]]+$'`,
		),
	],
);

/**
 * "Notify me" requests for a size that is out of stock.
 *
 * The phone number is stored without spaces or separators so one customer
 * cannot create duplicates by formatting the number differently. Staff read
 * these rows in the backoffice and reach the customer on WhatsApp.
 */
export const stockNotificationRequests = pgTable(
	"stock_notification_requests",
	{
		id: primaryId(),
		productId: uuid("product_id").notNull(),
		size: text("size").notNull(),
		phone: text("phone").notNull(),
		...timestamps(),
	},
	(table) => [
		foreignKey({
			columns: [table.productId],
			foreignColumns: [products.id],
			name: "stock_notification_requests_product_id_products_id_fkey",
		}).onDelete("cascade"),
		uniqueIndex("stock_notification_requests_product_size_phone_key").on(
			table.productId,
			table.size,
			table.phone,
		),
		check(
			"stock_notification_requests_size_check",
			sql`char_length(${table.size}) between 1 and 20`,
		),
		check(
			"stock_notification_requests_phone_check",
			sql`${table.phone} ~ '^\\+?[0-9]{7,15}$'`,
		),
	],
);
