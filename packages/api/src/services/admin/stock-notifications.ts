import type { Database } from "@jamcas-boutique/db";
import { products } from "@jamcas-boutique/db/schema/catalogue";
import { stockNotificationRequests } from "@jamcas-boutique/db/schema/marketing";
import { count, desc, eq } from "drizzle-orm";

export type ListStockNotificationRequestsInput = {
	limit: number;
	offset: number;
};

/**
 * OWNER/MANAGER list of "notify me" requests for out-of-stock sizes, newest
 * first. The phone number is personal data, so this stays behind a staff role.
 */
export async function listStockNotificationRequests(
	db: Database,
	input: ListStockNotificationRequestsInput,
) {
	const [rows, total] = await Promise.all([
		db
			.select({
				id: stockNotificationRequests.id,
				productId: stockNotificationRequests.productId,
				productName: products.name,
				styleNumber: products.styleNumber,
				slug: products.slug,
				size: stockNotificationRequests.size,
				phone: stockNotificationRequests.phone,
				createdAt: stockNotificationRequests.createdAt,
			})
			.from(stockNotificationRequests)
			.innerJoin(products, eq(products.id, stockNotificationRequests.productId))
			.orderBy(desc(stockNotificationRequests.createdAt))
			.limit(input.limit)
			.offset(input.offset),
		db.select({ value: count() }).from(stockNotificationRequests),
	]);

	return { items: rows, total: total[0]?.value ?? 0 };
}
