import { expect, type Page, test } from "@playwright/test";

import {
	ensureAvailableStock,
	inventorySnapshot,
	saleByReference,
} from "./sales-db";

/**
 * Customer online checkout E2E: product page -> bag -> checkout -> mock
 * payment (or cancellation) -> order history, with the stock hold checked in
 * PostgreSQL before and after.
 *
 * Runs serially because both specs hold/resell the same variant at the same
 * branch; each order is a fresh sale with its own reference.
 */

test.describe.configure({ mode: "serial" });

const ANNEX_BRANCH = "Jamcas Boutique - Annex Branch";
const SKU = "JB-AC-001-OS-GLD";
const PRODUCT_PATH = "/products/JB-AC-001";
const PRODUCT_NAME = "Beaded Clutch";
const QUANTITY = 1;
const MIN_AVAILABLE = 4;

function saleReferenceFromUrl(page: Page): string {
	const reference = page.url().match(/SALE-\d{8}-[A-Z0-9]{8}/)?.[0];
	expect(
		reference,
		"the confirmation URL carries the sale reference",
	).toBeTruthy();
	return reference ?? "";
}

/** Open the product, pick the branch and put one variant in the bag. */
async function addToBag(page: Page) {
	await page.goto(PRODUCT_PATH);
	await expect(page.getByRole("heading", { name: PRODUCT_NAME })).toBeVisible();
	await page.getByLabel("Branch").selectOption({ label: ANNEX_BRANCH });

	await page.getByRole("button", { name: "Add to bag" }).click();
	await page.getByRole("link", { name: "View bag" }).click();
	await expect(page).toHaveURL(/\/cart$/);
	await expect(page.getByText("1 item in your bag")).toBeVisible();
}

/** Fill the checkout form and land on the order confirmation page. */
async function placeOrder(page: Page, phone: string): Promise<string> {
	await page.getByRole("link", { name: "Go to checkout" }).click();
	await expect(page).toHaveURL(/\/checkout$/);

	await page
		.getByLabel("Branch", { exact: true })
		.selectOption({ label: ANNEX_BRANCH });
	await page.getByLabel("Full name").fill("E2E Checkout Customer");
	await page.getByLabel("Phone").fill(phone);
	await page.getByRole("button", { name: "Place order" }).click();

	await expect(page).toHaveURL(/\/checkout\/SALE-/);
	const reference = saleReferenceFromUrl(page);
	await expect(page.getByRole("heading", { name: reference })).toBeVisible();
	return reference;
}

test("online checkout holds stock, mock payment pays it and consumes the hold once", async ({
	page,
}) => {
	await ensureAvailableStock({
		sku: SKU,
		branchName: ANNEX_BRANCH,
		minimum: MIN_AVAILABLE,
	});
	const before = await inventorySnapshot({
		sku: SKU,
		branchName: ANNEX_BRANCH,
	});

	await addToBag(page);
	const reference = await placeOrder(page, "+254700000001");

	// Checkout creates a hold: reserved up, on hand unchanged.
	const held = await inventorySnapshot({
		sku: SKU,
		branchName: ANNEX_BRANCH,
	});
	expect(held.onHand).toBe(before.onHand);
	expect(held.reserved).toBe(before.reserved + QUANTITY);

	await expect(
		page.getByText("Awaiting payment", { exact: true }),
	).toBeVisible();
	await expect(page.getByText(/Test mode/)).toBeVisible();
	await page.getByRole("button", { name: "Pay now (test mode)" }).click();

	await expect(
		page.getByRole("heading", { name: "Payment received" }),
	).toBeVisible();
	await expect(
		page.locator("header").getByText("Paid", { exact: true }),
	).toBeVisible();

	// PostgreSQL: ONLINE sale, one succeeded provider payment, one SALE
	// movement, and the hold consumed exactly once.
	const sale = await saleByReference(reference);
	expect(sale.channel).toBe("ONLINE");
	expect(sale.status).toBe("PAID");
	expect(sale.branchName).toBe(ANNEX_BRANCH);
	expect(sale.amountPaidMinor).toBe(sale.totalMinor);
	expect(sale.payments).toHaveLength(1);
	expect(sale.payments[0]).toMatchObject({
		status: "SUCCEEDED",
		provider: "MOCK",
		amountMinor: sale.totalMinor,
	});
	expect(sale.saleMovements).toHaveLength(1);
	expect(sale.saleMovements[0]).toMatchObject({
		movementType: "SALE",
		quantityDelta: -QUANTITY,
		sku: SKU,
	});

	const after = await inventorySnapshot({
		sku: SKU,
		branchName: ANNEX_BRANCH,
	});
	expect(after.onHand).toBe(before.onHand - QUANTITY);
	expect(after.reserved).toBe(before.reserved);

	// The order appears in the customer's history.
	await page.goto("/account/orders");
	const order = page.getByRole("article", { name: reference });
	await expect(order).toBeVisible();
	await expect(order.getByText("Paid", { exact: true })).toBeVisible();
});

test("cancelling an unpaid online order releases the hold", async ({
	page,
}) => {
	await ensureAvailableStock({
		sku: SKU,
		branchName: ANNEX_BRANCH,
		minimum: MIN_AVAILABLE,
	});
	const before = await inventorySnapshot({
		sku: SKU,
		branchName: ANNEX_BRANCH,
	});

	await addToBag(page);
	const reference = await placeOrder(page, "+254700000002");

	const held = await inventorySnapshot({
		sku: SKU,
		branchName: ANNEX_BRANCH,
	});
	expect(held.reserved).toBe(before.reserved + QUANTITY);

	await page.getByRole("button", { name: "Cancel order" }).click();
	await page.getByRole("button", { name: "Confirm cancellation" }).click();

	await expect(
		page.getByRole("heading", { name: "This order was cancelled" }),
	).toBeVisible();

	const sale = await saleByReference(reference);
	expect(sale.channel).toBe("ONLINE");
	expect(sale.status).toBe("CANCELLED");
	expect(sale.payments).toHaveLength(0);
	expect(sale.saleMovements).toHaveLength(0);

	// The hold is released: nothing reserved, nothing sold.
	const after = await inventorySnapshot({
		sku: SKU,
		branchName: ANNEX_BRANCH,
	});
	expect(after).toEqual(before);

	await page.goto("/account/orders");
	const order = page.getByRole("article", { name: reference });
	await expect(order).toBeVisible();
	await expect(order.getByText("Cancelled", { exact: true })).toBeVisible();
});
