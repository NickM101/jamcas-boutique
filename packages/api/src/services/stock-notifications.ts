import type { Database } from "@jamcas-boutique/db";
import { products } from "@jamcas-boutique/db/schema/catalogue";
import { stockNotificationRequests } from "@jamcas-boutique/db/schema/marketing";
import { and, eq } from "drizzle-orm";

import { ServiceError } from "./errors";

/** Keep digits and a leading + so formatting variants collapse to one row. */
export function normalisePhone(phone: string): string {
	const trimmed = phone.trim();
	const hasPlus = trimmed.startsWith("+");
	const digits = trimmed.replace(/\D/g, "");
	return `${hasPlus ? "+" : ""}${digits}`;
}

export type StockNotificationInput = {
	productId: string;
	size: string;
	phone: string;
};

/**
 * Record a "notify me" request for an out-of-stock size.
 *
 * Re-submitting the same product, size and number succeeds without a second
 * row, and the response never reveals whether a request already existed.
 */
export async function requestStockNotification(
	db: Database,
	input: StockNotificationInput,
) {
	const phone = normalisePhone(input.phone);
	if (!/^\+?\d{7,15}$/.test(phone)) {
		throw new ServiceError("BAD_REQUEST", "Enter a valid phone number");
	}

	const size = input.size.trim().toUpperCase();
	if (!size || size.length > 20) {
		throw new ServiceError("BAD_REQUEST", "Choose a size");
	}

	const [product] = await db
		.select({ id: products.id })
		.from(products)
		.where(and(eq(products.id, input.productId), eq(products.active, true)));
	if (!product) {
		throw new ServiceError("NOT_FOUND", "Product not found");
	}

	await db
		.insert(stockNotificationRequests)
		.values({ productId: product.id, size, phone })
		.onConflictDoNothing();

	return { requested: true };
}
