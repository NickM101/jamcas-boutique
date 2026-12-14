import { randomUUID } from "node:crypto";

import { expect, type Page, test } from "@playwright/test";

/**
 * Authenticated staff transfer E2E: create -> dispatch -> receive, with the
 * single-receipt rule (P-008) checked through the UI afterwards.
 *
 * The source variant is topped up through the inventory screen first so the
 * flow can run repeatedly against the same database without exhausting stock.
 */

const SOURCE_BRANCH = "Jamcas Boutique - Main Branch";
const DESTINATION_BRANCH = "Jamcas Boutique - Annex Branch";
const SKU = "JB-TP-001-M-IVY";
const TRANSFER_QUANTITY = 2;
const TOP_UP_QUANTITY = 10;

async function gotoInventory(page: Page, branchName: string) {
	await page.goto("/staff/inventory");
	await expect(
		page.getByRole("heading", { name: "Branch inventory" }),
	).toBeVisible();
	await page.getByLabel("Branch").selectOption({ label: branchName });
}

function rowFor(page: Page, sku: string) {
	return page.getByRole("row", { name: new RegExp(sku) });
}

async function onHand(page: Page, sku: string) {
	const text = await rowFor(page, sku)
		.getByTestId("inventory-on-hand")
		.innerText();
	const value = Number.parseInt(text, 10);
	expect(Number.isNaN(value), `on hand for ${sku} is numeric`).toBe(false);
	return value;
}

test("create, dispatch, receive and refuse a second receipt", async ({
	page,
}) => {
	const runId = randomUUID().slice(0, 8).toUpperCase();

	// Keep the source stocked across repeated runs (audited RECEIPT movement).
	await gotoInventory(page, SOURCE_BRANCH);
	const sourceBeforeTopUp = await onHand(page, SKU);
	await rowFor(page, SKU)
		.getByRole("button", { name: `Receive stock for ${SKU}` })
		.click();
	const receiveStockDialog = page.getByRole("dialog", {
		name: "Receive stock",
	});
	await receiveStockDialog
		.getByLabel("Quantity received")
		.fill(String(TOP_UP_QUANTITY));
	await receiveStockDialog
		.getByLabel("External reference")
		.fill(`E2E-TRANSFER-TOPUP-${runId}`);
	await receiveStockDialog
		.getByRole("button", { name: "Receive stock" })
		.click();
	await expect(page.locator("p[role=status]")).toContainText(
		`Stock received for ${SKU}.`,
	);
	const sourceOnHand = sourceBeforeTopUp + TOP_UP_QUANTITY;
	await expect(rowFor(page, SKU).getByTestId("inventory-on-hand")).toHaveText(
		String(sourceOnHand),
	);

	await page.getByLabel("Branch").selectOption({ label: DESTINATION_BRANCH });
	const destinationBefore = await onHand(page, SKU);

	// Create the transfer.
	await page.goto("/staff/transfers");
	await expect(
		page.getByRole("heading", { name: "Stock transfers" }),
	).toBeVisible();

	await page.getByLabel("From branch").selectOption({ label: SOURCE_BRANCH });
	await page
		.getByLabel("To branch")
		.selectOption({ label: DESTINATION_BRANCH });

	const variantSelect = page.getByLabel("Variant for line 1");
	const variantOption = variantSelect.locator("option", { hasText: SKU });
	const variantId = await variantOption.getAttribute("value");
	expect(variantId, `source variant ${SKU} is selectable`).toBeTruthy();
	await variantSelect.selectOption(variantId ?? "");
	await page.getByLabel("Qty 1").fill(String(TRANSFER_QUANTITY));
	await page.getByRole("button", { name: "Create transfer" }).click();

	const notice = page.locator("p[role=status]");
	await expect(notice).toContainText("created.");
	const reference = (await notice.innerText()).match(/TRF-[A-Z0-9-]+/)?.[0];
	expect(reference, "transfer reference shown in the notice").toBeTruthy();
	const article = page.getByRole("article", { name: reference ?? "" });
	await expect(article).toBeVisible();

	// Dispatch: the source branch stock drops.
	await article.getByRole("button", { name: `Dispatch ${reference}` }).click();
	const dispatchDialog = page.getByRole("dialog", {
		name: "Dispatch transfer?",
	});
	await dispatchDialog
		.getByRole("button", { name: "Dispatch", exact: true })
		.click();
	await expect(notice).toContainText("dispatched.");
	await expect(article.getByText("Dispatched", { exact: true })).toBeVisible();

	await gotoInventory(page, SOURCE_BRANCH);
	await expect(rowFor(page, SKU).getByTestId("inventory-on-hand")).toHaveText(
		String(sourceOnHand - TRANSFER_QUANTITY),
	);

	// Receive: the destination stock rises, once.
	await page.goto("/staff/transfers");
	await article.getByRole("button", { name: `Receive ${reference}` }).click();
	const receiveDialog = page.getByRole("dialog", {
		name: "Receive transfer?",
	});
	await receiveDialog
		.getByRole("button", { name: "Receive", exact: true })
		.click();
	await expect(page.locator("p[role=status]")).toContainText("received.");
	await expect(article.getByText("Received", { exact: true })).toBeVisible();
	// P-008: no second receipt is offered once the transfer is received.
	await expect(article.getByRole("button", { name: /Receive/ })).toHaveCount(0);

	await gotoInventory(page, DESTINATION_BRANCH);
	await expect(rowFor(page, SKU).getByTestId("inventory-on-hand")).toHaveText(
		String(destinationBefore + TRANSFER_QUANTITY),
	);
});
