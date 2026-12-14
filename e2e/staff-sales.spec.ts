import { expect, type Locator, type Page, test } from "@playwright/test";

import {
	ensureAvailableStock,
	inventorySnapshot,
	saleByReference,
} from "./sales-db";

/**
 * Staff POS E2E against the real stack: UI -> tRPC -> PostgreSQL.
 *
 * The specs mutate stock, so the file runs serially. Stock is topped up
 * through the database helper first (the dev database persists between runs)
 * and every assertion is a delta read before/after, never a fixed total.
 */

test.describe.configure({ mode: "serial" });

const MAIN_BRANCH = "Jamcas Boutique - Main Branch";
const SKU = "JB-DR-001-L-EMR";
const SEARCH_TERM = "JB-DR-001";
/** Enough for the cash + split sales of one run with headroom. */
const MIN_AVAILABLE = 6;
const QUANTITY = 1;

/** Integer KES minor units from a `KES 8,500` / `KES 8,500.50` label. */
function parseKes(text: string): number {
	const match = /KES\s*([\d,]+)(?:\.(\d{2}))?/.exec(text);
	if (!match) {
		throw new Error(`E2E: could not parse a KES amount from "${text}"`);
	}
	const whole = Number((match[1] ?? "").replaceAll(",", ""));
	const cents = Number(match[2] ?? "0");
	return whole * 100 + cents;
}

/** Inverse of the UI formatter for typing an amount back into a KES input. */
function kesInput(minor: number): string {
	const whole = Math.trunc(minor / 100);
	const cents = minor % 100;
	return cents === 0
		? String(whole)
		: `${whole}.${cents.toString().padStart(2, "0")}`;
}

async function openPos(page: Page, branchName = MAIN_BRANCH) {
	await page.goto("/staff/sales");
	await expect(
		page.getByRole("heading", { name: "Point of sale" }),
	).toBeVisible();
	await page.getByLabel("Branch").selectOption({ label: branchName });
}

async function addVariantToSale(page: Page, sku: string) {
	await page.getByLabel("Search catalogue").fill(SEARCH_TERM);

	const add = page.getByRole("button", { name: `Add ${sku} to sale` });
	await expect(add).toBeEnabled();
	await add.click();

	await expect(page.getByTestId(`line-total-${sku}`)).toBeVisible();
}

/** The receipt panel; its accessible name starts with the sale reference. */
function receiptPanel(page: Page): Locator {
	return page.getByRole("region", { name: /Receipt SALE-/ });
}

async function receiptReference(receipt: Locator): Promise<string> {
	const heading = await receipt.getByRole("heading", { level: 2 }).innerText();
	const reference = heading.match(/SALE-\d{8}-[A-Z0-9]{8}/)?.[0];
	expect(reference, "the receipt shows a SALE- reference").toBeTruthy();
	return reference ?? "";
}

test("cash sale completes, records one cash payment and deducts stock once", async ({
	page,
}) => {
	await ensureAvailableStock({
		sku: SKU,
		branchName: MAIN_BRANCH,
		minimum: MIN_AVAILABLE,
	});
	const before = await inventorySnapshot({ sku: SKU, branchName: MAIN_BRANCH });

	await openPos(page);
	await addVariantToSale(page, SKU);

	const totalMinor = parseKes(await page.getByTestId("cart-total").innerText());
	expect(totalMinor).toBeGreaterThan(0);

	await page.getByRole("button", { name: "Exact amount" }).click();
	await expect(page.getByTestId("payments-balance")).toHaveText("KES 0");
	await page.getByRole("button", { name: /^Complete sale/ }).click();

	const receipt = receiptPanel(page);
	await expect(receipt).toBeVisible();
	const reference = await receiptReference(receipt);
	await expect(receipt.getByText("Completed", { exact: true })).toBeVisible();
	await expect(receipt.getByText(/Sale complete\. Payment of/)).toBeVisible();

	// PostgreSQL: one sale, one succeeded CASH payment, one SALE movement.
	const sale = await saleByReference(reference);
	expect(sale.status).toBe("COMPLETED");
	expect(sale.channel).toBe("POS");
	expect(sale.branchName).toBe(MAIN_BRANCH);
	expect(sale.totalMinor).toBe(totalMinor);
	expect(sale.amountPaidMinor).toBe(totalMinor);
	expect(sale.balanceDueMinor).toBe(0);
	expect(sale.payments).toHaveLength(1);
	expect(sale.payments[0]).toMatchObject({
		method: "CASH",
		status: "SUCCEEDED",
		amountMinor: totalMinor,
	});
	expect(sale.saleMovements).toHaveLength(1);
	expect(sale.saleMovements[0]).toMatchObject({
		movementType: "SALE",
		quantityDelta: -QUANTITY,
		sku: SKU,
	});

	const after = await inventorySnapshot({ sku: SKU, branchName: MAIN_BRANCH });
	expect(after.onHand).toBe(before.onHand - QUANTITY);
	expect(after.reserved).toBe(before.reserved);
});

test("split payment stays pending until the M-Pesa balance is recorded", async ({
	page,
}) => {
	await ensureAvailableStock({
		sku: SKU,
		branchName: MAIN_BRANCH,
		minimum: MIN_AVAILABLE,
	});
	const before = await inventorySnapshot({ sku: SKU, branchName: MAIN_BRANCH });

	await openPos(page);
	await addVariantToSale(page, SKU);

	const totalMinor = parseKes(await page.getByTestId("cart-total").innerText());
	const depositMinor = 100; // KES 1 cash deposit.
	expect(totalMinor).toBeGreaterThan(depositMinor);

	await page.getByLabel("Payment amount 1").fill(kesInput(depositMinor));
	await page.getByRole("button", { name: /^Complete sale/ }).click();

	const receipt = receiptPanel(page);
	await expect(receipt).toBeVisible();
	const reference = await receiptReference(receipt);
	await expect(
		receipt.getByText("Payment pending", { exact: true }),
	).toBeVisible();

	const balanceMinor = parseKes(
		await receipt.getByText(/Part payment recorded/).innerText(),
	);
	expect(balanceMinor).toBe(totalMinor - depositMinor);

	// Settle the balance as M-Pesa from the receipt's payment form.
	await receipt.getByLabel("Method").selectOption("MPESA");
	await receipt
		.getByLabel("Payment amount to record")
		.fill(kesInput(balanceMinor));
	await receipt.getByRole("button", { name: "Record payment" }).click();

	await expect(receipt.getByText("Payment recorded.")).toBeVisible();
	await expect(receipt.getByText("Completed", { exact: true })).toBeVisible();
	await expect(receipt.getByText(/Cash · succeeded/)).toBeVisible();
	await expect(receipt.getByText(/M-Pesa · succeeded/)).toBeVisible();

	const sale = await saleByReference(reference);
	expect(sale.status).toBe("COMPLETED");
	expect(sale.amountPaidMinor).toBe(totalMinor);
	expect(sale.balanceDueMinor).toBe(0);
	expect(sale.payments).toHaveLength(2);
	expect(
		sale.payments.find((payment) => payment.method === "CASH"),
	).toMatchObject({ status: "SUCCEEDED", amountMinor: depositMinor });
	expect(
		sale.payments.find((payment) => payment.method === "MPESA"),
	).toMatchObject({ status: "SUCCEEDED", amountMinor: balanceMinor });

	// The balance payment must not deduct stock a second time.
	expect(sale.saleMovements).toHaveLength(1);
	expect(sale.saleMovements[0]).toMatchObject({
		movementType: "SALE",
		quantityDelta: -QUANTITY,
		sku: SKU,
	});
	const after = await inventorySnapshot({ sku: SKU, branchName: MAIN_BRANCH });
	expect(after.onHand).toBe(before.onHand - QUANTITY);
	expect(after.reserved).toBe(before.reserved);
});
