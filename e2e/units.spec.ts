import { expect, type Locator, type Page, test } from "@playwright/test";

import { returnByReference } from "./returns-db";
import { inventorySnapshot, saleByReference } from "./sales-db";
import {
	productIdByStyleNumber,
	receiptMovements,
	returnUnitLinks,
	saleItemsForSale,
	saleUnitLinks,
	transferUnitLinks,
	unitBySerial,
	unitsForSku,
} from "./units-db";

/**
 * Serialized unit E2E against the real stack: admin UI -> POS -> return ->
 * transfer -> PostgreSQL.
 *
 * One physical garment is followed through its whole life. Every run creates
 * a fresh product/variant with a timestamp suffix, so serials, SKUs and
 * external references never collide with earlier runs on the persistent dev
 * database. Assertions are scoped to that run's references and never depend on
 * absolute totals, and the created product is deactivated afterwards.
 *
 * The return request is made through the API as staff (there is no staff
 * request UI; the customer order page owns that action), while approve,
 * receive-with-unit-selection and completion go through the staff returns UI.
 */

test.describe.configure({ mode: "serial", timeout: 180_000 });

const API_URL = process.env.E2E_API_URL ?? "http://localhost:3000";
const STAFF_STATE = "e2e/.auth/staff.json";

const MAIN_BRANCH = "Jamcas Boutique - Main Branch";
const ANNEX_BRANCH = "Jamcas Boutique - Annex Branch";

/** Short, unique, uppercase suffix for this run's style number and serials. */
const RUN = `${Date.now().toString(36)}${Math.random()
	.toString(36)
	.slice(2, 6)}`.toUpperCase();
const STYLE_NUMBER = `E2E-UNIT-${RUN}`;
const PRODUCT_NAME = `E2E Serialized Dress ${RUN}`;
const SKU = `E2E-UNIT-${RUN}-M-BLK`;
const SERIAL_A = `E2E-${RUN}-A`;
const SERIAL_B = `E2E-${RUN}-B`;
const RECEIPT_REFERENCE = `E2E-UNIT-RECEIPT-${RUN}`;

let saleReference = "";
let soldSerial = "";
let returnReference = "";
let transferReference = "";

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

/** Same formatting as apps/web/src/lib/money.ts (integer minor units). */
function formatKes(minorUnits: number): string {
	const whole = Math.trunc(minorUnits);
	const absolute = Math.abs(whole);
	const major = Math.floor(absolute / 100);
	const cents = absolute % 100;
	const grouped = major.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
	return `KES ${grouped}${cents === 0 ? "" : `.${cents.toString().padStart(2, "0")}`}`;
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

/** Open one return from the staff returns list. */
async function openStaffReturn(
	page: Page,
	reference: string,
): Promise<Locator> {
	await page.goto("/staff/returns");
	const row = page.getByRole("article", { name: reference });
	await expect(row).toBeVisible();
	await row.getByRole("button", { name: "Open return" }).click();

	const dialog = page.getByRole("dialog", { name: `Return ${reference}` });
	await expect(dialog).toBeVisible();
	return dialog;
}

/**
 * Click a staff action, fill anything the confirmation needs, then confirm it.
 * The action button and the confirmation button share a name, so the confirm
 * is scoped to the confirmation fieldset.
 */
async function runStaffAction(
	dialog: Locator,
	label: string,
	beforeConfirm?: (fieldset: Locator) => Promise<void>,
): Promise<void> {
	const action = dialog
		.getByRole("button", { name: label, exact: true })
		.first();
	await expect(
		action,
		`the staff dialog offers "${label}" for this status and role`,
	).toBeVisible({ timeout: 15_000 });
	await action.click();

	const fieldset = dialog.locator("fieldset");
	const confirm = fieldset.getByRole("button", { name: label, exact: true });
	await expect(confirm).toBeVisible();
	if (beforeConfirm) {
		await beforeConfirm(fieldset);
	}
	await confirm.click();
	await expect(dialog.getByRole("status")).toContainText(`${label} saved.`);
}

test.afterAll(async ({ browser }) => {
	// Repeatability: retire this run's product (never delete it). The variant
	// and units stay for history, exactly like the admin spec's deactivation.
	const productId = await productIdByStyleNumber(STYLE_NUMBER);
	if (!productId) {
		return;
	}
	const context = await browser.newContext({ storageState: STAFF_STATE });
	try {
		const response = await context.request.post(
			`${API_URL}/trpc/admin.products.setActive`,
			{ data: { productId, active: false } },
		);
		expect(
			response.ok(),
			`deactivating ${STYLE_NUMBER} failed: ${response.status()} ${await response.text()}`,
		).toBeTruthy();
	} finally {
		await context.close();
	}
});

test("OWNER receives two serialized units for a new variant", async ({
	page,
}) => {
	await page.goto("/staff/admin/catalogue/new");
	await expect(
		page.getByRole("heading", { name: "New product" }),
	).toBeVisible();

	await page.getByLabel("Style number").fill(STYLE_NUMBER);
	await page.getByLabel("Name", { exact: true }).fill(PRODUCT_NAME);
	await page.getByLabel("Category").selectOption({ label: "Dresses" });
	await page.getByLabel("Base price (KES)").fill("1800");
	await page.getByRole("button", { name: "Create product" }).click();

	await expect(
		page.getByRole("heading", { name: "Edit product" }),
	).toBeVisible();
	await expect(page.getByLabel("Style number")).toHaveValue(STYLE_NUMBER);

	// One variant, still quantity-tracked and with zero stock.
	await page.getByRole("button", { name: "Add variant" }).click();
	const variantDialog = page.getByRole("dialog", { name: "Add variant" });
	await variantDialog.getByLabel("SKU").fill(SKU);
	await variantDialog.getByLabel("Size").fill("M");
	await variantDialog.getByLabel("Colour").fill("Black");
	await variantDialog.getByRole("button", { name: "Add variant" }).click();
	await expect(variantDialog).toBeHidden();

	const variants = page.getByRole("list", { name: "Product variants" });
	await expect(variants.getByText(SKU)).toBeVisible();
	await expect(variants.getByText("Quantity tracked")).toBeVisible();

	// U-004: switching to SERIALIZED is allowed at zero stock.
	await page
		.getByRole("button", { name: `Switch ${SKU} to serialized tracking` })
		.click();
	const trackingDialog = page.getByRole("dialog", {
		name: "Switch to serialized tracking?",
	});
	await trackingDialog.getByRole("button", { name: "Switch tracking" }).click();
	await expect(trackingDialog).toBeHidden();

	const unitsPanel = page.getByRole("region", { name: `Units for ${SKU}` });
	await expect(
		unitsPanel.getByRole("heading", { name: "Serialized units" }),
	).toBeVisible();
	await expect(
		variants.getByRole("button", {
			name: `Switch ${SKU} to quantity tracking`,
		}),
	).toBeVisible();

	// Receive two units with explicit serials at Main Branch.
	await unitsPanel.getByRole("button", { name: "Receive units" }).click();
	const receiveDialog = page.getByRole("dialog", { name: "Receive units" });
	await receiveDialog.getByLabel("Branch").selectOption({ label: MAIN_BRANCH });
	await receiveDialog.getByLabel("Quantity received").fill("2");
	await receiveDialog.getByLabel("External reference").fill(RECEIPT_REFERENCE);
	await receiveDialog
		.getByRole("radio", { name: "Enter serials myself" })
		.check();
	await receiveDialog
		.getByLabel("Serials (one per line)")
		.fill(`${SERIAL_A}\n${SERIAL_B}`);
	await receiveDialog.getByRole("button", { name: "Receive units" }).click();

	await expect(receiveDialog).toBeHidden();
	await expect(unitsPanel.getByRole("status")).toHaveText(
		"2 unit(s) received.",
	);

	// Product bug workaround: useReceiveUnits only invalidates the products
	// query, not admin.units.list, so the panel keeps showing its old list
	// until a reload. Reload before asserting the rendered table.
	await page.reload();
	const unitTable = unitsPanel.getByRole("table", { name: `Units for ${SKU}` });
	for (const serial of [SERIAL_A, SERIAL_B]) {
		const row = unitTable.getByRole("row", { name: new RegExp(serial) });
		await expect(row).toContainText(MAIN_BRANCH);
		await expect(row).toContainText("In stock");
	}

	// PostgreSQL: two units, the projection and one aggregate RECEIPT.
	const units = await unitsForSku(SKU);
	expect(units).toHaveLength(2);
	expect(units.map((unit) => unit.serial).sort()).toEqual(
		[SERIAL_A, SERIAL_B].sort(),
	);
	for (const unit of units) {
		expect(unit.status).toBe("IN_STOCK");
		expect(unit.branchName).toBe(MAIN_BRANCH);
	}

	const stock = await inventorySnapshot({
		sku: SKU,
		branchName: MAIN_BRANCH,
	});
	expect(stock.onHand).toBe(2);
	expect(stock.reserved).toBe(0);

	const movements = await receiptMovements({
		sku: SKU,
		referenceId: RECEIPT_REFERENCE,
	});
	expect(movements).toHaveLength(1);
	expect(movements[0]).toMatchObject({
		quantityDelta: 2,
		movementType: "RECEIPT",
		reasonCode: "UNIT_RECEIPT",
		referenceType: "EXTERNAL_RECEIPT",
	});
});

test("POS cash sale allocates one unit and marks it SOLD", async ({ page }) => {
	await page.goto("/staff/sales");
	await expect(
		page.getByRole("heading", { name: "Point of sale" }),
	).toBeVisible();
	await page.getByLabel("Branch").selectOption({ label: MAIN_BRANCH });
	// The POS catalogue search matches product name/style number, not SKU.
	await page.getByLabel("Search catalogue").fill(STYLE_NUMBER);

	const add = page.getByRole("button", { name: `Add ${SKU} to sale` });
	await expect(add).toBeEnabled();
	await add.click();
	await expect(page.getByTestId(`line-total-${SKU}`)).toBeVisible();

	const totalMinor = parseKes(await page.getByTestId("cart-total").innerText());
	expect(totalMinor).toBeGreaterThan(0);

	await page.getByRole("button", { name: "Exact amount" }).click();
	await expect(page.getByTestId("payments-balance")).toHaveText("KES 0");
	await page.getByRole("button", { name: /^Complete sale/ }).click();

	const receipt = receiptPanel(page);
	await expect(receipt).toBeVisible();
	saleReference = await receiptReference(receipt);
	await expect(receipt.getByText("Completed", { exact: true })).toBeVisible();

	// The receipt names the physical unit that left the shelf.
	await expect(receipt.getByText(/Units:/)).toBeVisible();
	const receiptText = await receipt.innerText();
	soldSerial =
		[SERIAL_A, SERIAL_B].find((serial) => receiptText.includes(serial)) ?? "";
	expect(
		soldSerial,
		"the receipt shows one of the received serials",
	).toBeTruthy();

	// PostgreSQL: exactly one active sale link, unit SOLD, stock down by one.
	const sale = await saleByReference(saleReference);
	expect(sale.status).toBe("COMPLETED");
	expect(sale.channel).toBe("POS");
	expect(sale.branchName).toBe(MAIN_BRANCH);

	const links = await saleUnitLinks(saleReference);
	const activeLinks = links.filter((link) => link.releasedAt === null);
	expect(activeLinks).toHaveLength(1);
	expect(activeLinks[0]?.serial).toBe(soldSerial);

	const unit = await unitBySerial(soldSerial);
	expect(unit.status).toBe("SOLD");
	expect(unit.branchName).toBe(MAIN_BRANCH);

	const stock = await inventorySnapshot({
		sku: SKU,
		branchName: MAIN_BRANCH,
	});
	expect(stock.onHand).toBe(1);
	expect(stock.reserved).toBe(0);
});

test("return restocks the same unit and refunds the sale", async ({ page }) => {
	// No staff request UI exists, so the return is requested through the API
	// with the staff session; every processing step below uses the UI.
	const sale = await saleByReference(saleReference);
	const saleItems = await saleItemsForSale(sale.id);
	expect(saleItems).toHaveLength(1);

	const requestResponse = await page.request.post(
		`${API_URL}/trpc/returns.request`,
		{
			data: {
				saleId: sale.id,
				items: [
					{
						saleItemId: saleItems[0]?.id,
						quantity: 1,
						condition: "SELLABLE",
						restock: true,
					},
				],
				reason: "E2E: serialized unit does not fit",
			},
		},
	);
	expect(
		requestResponse.ok(),
		`returns.request failed: ${requestResponse.status()} ${await requestResponse.text()}`,
	).toBeTruthy();
	const requestedBody = (await requestResponse.json()) as {
		result?: { data?: { reference?: string } };
	};
	returnReference = requestedBody.result?.data?.reference ?? "";
	expect(returnReference, "the API returns a RET- reference").toMatch(/^RET-/);

	const requested = await returnByReference(returnReference);
	const refundTotal = requested.items.reduce(
		(sum, item) => sum + item.refundMinor,
		0,
	);
	expect(refundTotal).toBeGreaterThan(0);

	const dialog = await openStaffReturn(page, returnReference);
	await runStaffAction(dialog, "Approve");
	await expect(dialog.getByText("Approved", { exact: true })).toBeVisible();

	// Staff receive must select the exact sold unit.
	await runStaffAction(dialog, "Receive items", async (fieldset) => {
		const unitCheckbox = fieldset.getByRole("checkbox", {
			name: new RegExp(soldSerial),
		});
		await expect(unitCheckbox).toBeVisible();
		await unitCheckbox.check();
	});
	await expect(dialog.getByText("Received", { exact: true })).toBeVisible();

	await runStaffAction(dialog, "Complete and refund", async (fieldset) => {
		await expect(fieldset.getByText("Total refund")).toBeVisible();
		await expect(
			fieldset.getByText(formatKes(refundTotal)).first(),
		).toBeVisible();
	});
	await expect(dialog.getByText("Completed", { exact: true })).toBeVisible();

	// PostgreSQL: the same garment is back IN_STOCK at Main, the sale link is
	// released, the return keeps its unit history and one refund exists.
	const unit = await unitBySerial(soldSerial);
	expect(unit.status).toBe("IN_STOCK");
	expect(unit.branchName).toBe(MAIN_BRANCH);

	const stock = await inventorySnapshot({
		sku: SKU,
		branchName: MAIN_BRANCH,
	});
	expect(stock.onHand).toBe(2);
	expect(stock.reserved).toBe(0);

	const links = await saleUnitLinks(saleReference);
	expect(links).toHaveLength(1);
	expect(links[0]?.serial).toBe(soldSerial);
	expect(links[0]?.releasedAt).not.toBeNull();

	const returnUnits = await returnUnitLinks(returnReference);
	expect(returnUnits).toHaveLength(1);
	expect(returnUnits[0]?.serial).toBe(soldSerial);

	const detail = await returnByReference(returnReference);
	expect(detail.status).toBe("COMPLETED");
	expect(detail.items).toHaveLength(1);
	expect(detail.items[0]).toMatchObject({
		sku: SKU,
		quantity: 1,
		condition: "SELLABLE",
		restock: true,
	});
	expect(detail.refunds).toHaveLength(1);
	expect(detail.refunds[0]?.amountMinor).toBe(refundTotal);
	expect(detail.movements).toHaveLength(1);
	expect(detail.movements[0]).toMatchObject({
		movementType: "ADJUSTMENT",
		reasonCode: "RETURN_RESTOCK",
		quantityDelta: 1,
		sku: SKU,
	});
});

test("transfer moves the remaining unit from Main to Annex", async ({
	page,
}) => {
	const transferSerial = soldSerial === SERIAL_A ? SERIAL_B : SERIAL_A;

	await page.goto("/staff/transfers");
	await expect(
		page.getByRole("heading", { name: "Stock transfers" }),
	).toBeVisible();
	await page.getByLabel("From branch").selectOption({ label: MAIN_BRANCH });
	await page.getByLabel("To branch").selectOption({ label: ANNEX_BRANCH });

	const variantSelect = page.getByLabel("Variant for line 1");
	const variantOption = variantSelect.locator("option", { hasText: SKU });
	const variantId = await variantOption.getAttribute("value");
	expect(variantId, `source variant ${SKU} is selectable`).toBeTruthy();
	await variantSelect.selectOption(variantId ?? "");

	// The serialized line asks for the physical units; quantity follows.
	const unitFieldset = page.locator("fieldset").filter({
		hasText: "Units to transfer",
	});
	const unitCheckbox = unitFieldset.getByRole("checkbox", {
		name: new RegExp(transferSerial),
	});
	await expect(unitCheckbox).toBeVisible();
	await unitCheckbox.check();
	await expect(page.getByText("1 selected")).toBeVisible();

	await page.getByRole("button", { name: "Create transfer" }).click();

	const notice = page.locator("p[role=status]");
	await expect(notice).toContainText("created.");
	transferReference =
		(await notice.innerText()).match(/TRF-[A-Z0-9-]+/)?.[0] ?? "";
	expect(
		transferReference,
		"transfer reference shown in the notice",
	).toBeTruthy();

	const links = await transferUnitLinks(transferReference);
	expect(links).toHaveLength(1);
	expect(links[0]?.serial).toBe(transferSerial);
	expect(links[0]?.releasedAt).toBeNull();

	// Dispatch: source stock drops and the unit is in transit.
	await page
		.getByRole("article", { name: transferReference })
		.getByRole("button", { name: `Dispatch ${transferReference}` })
		.click();
	const dispatchDialog = page.getByRole("dialog", {
		name: "Dispatch transfer?",
	});
	await dispatchDialog
		.getByRole("button", { name: "Dispatch", exact: true })
		.click();
	await expect(notice).toContainText("dispatched.");

	let unit = await unitBySerial(transferSerial);
	expect(unit.status).toBe("IN_TRANSFER");
	expect(unit.branchName).toBe(MAIN_BRANCH);

	// Receive: the unit changes branch and the Annex projection rises.
	await page.reload();
	await page
		.getByRole("article", { name: transferReference })
		.getByRole("button", { name: `Receive ${transferReference}` })
		.click();
	const receiveDialog = page.getByRole("dialog", {
		name: "Receive transfer?",
	});
	await receiveDialog
		.getByRole("button", { name: "Receive", exact: true })
		.click();
	await expect(page.locator("p[role=status]")).toContainText("received.");

	unit = await unitBySerial(transferSerial);
	expect(unit.status).toBe("IN_STOCK");
	expect(unit.branchName).toBe(ANNEX_BRANCH);

	const mainStock = await inventorySnapshot({
		sku: SKU,
		branchName: MAIN_BRANCH,
	});
	const annexStock = await inventorySnapshot({
		sku: SKU,
		branchName: ANNEX_BRANCH,
	});
	expect(mainStock.onHand).toBe(1);
	expect(mainStock.reserved).toBe(0);
	expect(annexStock.onHand).toBe(1);
	expect(annexStock.reserved).toBe(0);

	const received = await transferUnitLinks(transferReference);
	expect(received).toHaveLength(1);
	expect(received[0]?.transferStatus).toBe("RECEIVED");
	expect(received[0]?.releasedAt).not.toBeNull();
});
