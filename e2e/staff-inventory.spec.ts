import { randomUUID } from "node:crypto";

import { expect, type Page, test } from "@playwright/test";

/**
 * Authenticated staff inventory E2E: real UI -> tRPC -> PostgreSQL.
 *
 * Counts are read from the screen at runtime (never hard-coded) and the tests
 * that mutate stock share one variant, so the file runs serially.
 */
test.describe.configure({ mode: "serial" });

const MAIN_BRANCH = "Jamcas Boutique - Main Branch";
const ANNEX_BRANCH = "Jamcas Boutique - Annex Branch";
const SKU = "JB-DR-001-S-EMR";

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

async function quantity(page: Page, sku: string, testId: string) {
	const text = await rowFor(page, sku).getByTestId(testId).innerText();
	const value = Number.parseInt(text, 10);
	expect(Number.isNaN(value), `${testId} for ${sku} is numeric`).toBe(false);
	return value;
}

test("branch inventory loads seeded rows", async ({ page }) => {
	await gotoInventory(page, MAIN_BRANCH);

	await expect(
		page.getByRole("columnheader", { name: "On hand" }),
	).toBeVisible();
	await expect(
		page.getByRole("columnheader", { name: "Reserved" }),
	).toBeVisible();
	await expect(
		page.getByRole("columnheader", { name: "Available" }),
	).toBeVisible();

	// Seeded catalogue rows for the main branch, without asserting counts.
	await expect(rowFor(page, SKU)).toBeVisible();
	await expect(rowFor(page, "JB-AC-002-OS-NVY")).toBeVisible();
	await expect(
		page.getByRole("table", {
			name: `Inventory by variant at ${MAIN_BRANCH}`,
		}),
	).toBeVisible();
});

test("adjusting a variant persists and keeps reserved/available consistent", async ({
	page,
}) => {
	await gotoInventory(page, ANNEX_BRANCH);

	const onHandBefore = await quantity(page, SKU, "inventory-on-hand");
	const reservedBefore = await quantity(page, SKU, "inventory-reserved");
	const availableBefore = await quantity(page, SKU, "inventory-available");
	expect(availableBefore).toBe(onHandBefore - reservedBefore);
	// The annex seed reserves stock, so this catches a broken reserved column.
	expect(reservedBefore).toBeGreaterThan(0);

	const delta = 2;
	await rowFor(page, SKU)
		.getByRole("button", { name: `Adjust stock for ${SKU}` })
		.click();

	const dialog = page.getByRole("dialog", { name: "Adjust stock" });
	await dialog.getByLabel("Quantity change").fill(String(delta));
	await dialog.getByLabel("Reason code").selectOption("STOCKTAKE");
	await dialog.getByLabel("Note (optional)").fill("E2E stocktake adjustment");
	await dialog.getByRole("button", { name: "Save adjustment" }).click();

	await expect(page.locator("p[role=status]")).toContainText(
		`Stock adjusted for ${SKU}.`,
	);
	await expect(rowFor(page, SKU).getByTestId("inventory-on-hand")).toHaveText(
		String(onHandBefore + delta),
	);
	await expect(rowFor(page, SKU).getByTestId("inventory-reserved")).toHaveText(
		String(reservedBefore),
	);
	await expect(rowFor(page, SKU).getByTestId("inventory-available")).toHaveText(
		String(availableBefore + delta),
	);

	// Persisted, not just optimistic UI state.
	await page.reload();
	await page.getByLabel("Branch").selectOption({ label: ANNEX_BRANCH });
	await expect(rowFor(page, SKU).getByTestId("inventory-on-hand")).toHaveText(
		String(onHandBefore + delta),
	);
	await expect(rowFor(page, SKU).getByTestId("inventory-reserved")).toHaveText(
		String(reservedBefore),
	);
});

test("receiving stock with an external reference increases stock", async ({
	page,
}) => {
	await gotoInventory(page, ANNEX_BRANCH);

	const onHandBefore = await quantity(page, SKU, "inventory-on-hand");
	const reservedBefore = await quantity(page, SKU, "inventory-reserved");
	const received = 3;
	const reference = `E2E-RECEIPT-${randomUUID().slice(0, 8).toUpperCase()}`;

	await rowFor(page, SKU)
		.getByRole("button", { name: `Receive stock for ${SKU}` })
		.click();

	const dialog = page.getByRole("dialog", { name: "Receive stock" });
	await dialog.getByLabel("Quantity received").fill(String(received));
	await dialog.getByLabel("External reference").fill(reference);
	await dialog.getByRole("button", { name: "Receive stock" }).click();

	await expect(page.locator("p[role=status]")).toContainText(
		`Stock received for ${SKU}.`,
	);
	await expect(rowFor(page, SKU).getByTestId("inventory-on-hand")).toHaveText(
		String(onHandBefore + received),
	);
	await expect(rowFor(page, SKU).getByTestId("inventory-reserved")).toHaveText(
		String(reservedBefore),
	);
});
