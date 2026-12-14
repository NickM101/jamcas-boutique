import {
	expect,
	type Locator,
	type Page,
	request as playwrightRequest,
	test,
} from "@playwright/test";

import { returnByReference } from "./returns-db";
import {
	ensureAvailableStock,
	inventorySnapshot,
	saleByReference,
} from "./sales-db";

/**
 * Returns and refunds E2E against the real stack: online sale -> customer
 * return request -> staff approve/receive/complete -> PostgreSQL.
 *
 * The dev database persists between runs, so every test buys a fresh sale,
 * asserts deltas by reference (sale/return) and never depends on absolute
 * stock or refund totals. The seeded catalogue only has a handful of units per
 * variant; `ensureAvailableStock` tops the variant up through an audited
 * RECEIPT movement first.
 *
 * Online sales are PAID after checkout and only become returnable once staff
 * mark them COMPLETED at collection. There is no staff UI for that transition
 * yet, so the helper below calls `sales.complete` through the API with the
 * saved staff session (the same server procedure the POS collection flow
 * uses).
 */

test.describe.configure({ mode: "serial", timeout: 180_000 });

const API_URL = process.env.E2E_API_URL ?? "http://localhost:3000";
const WEB_ORIGIN = process.env.E2E_WEB_ORIGIN ?? "http://localhost:3001";
const STAFF_STATE = "e2e/.auth/staff.json";

const MAIN_BRANCH = "Jamcas Boutique - Main Branch";
const SKU = "JB-AC-001-OS-GLD";
const PRODUCT_PATH = "/products/JB-AC-001";
const PRODUCT_NAME = "Beaded Clutch";
const MIN_AVAILABLE = 4;
const PASSWORD = "E2E-passw0rd-123";

/** Reference of the sale/checkout confirmation URL, e.g. SALE-20261215-ABCD1234. */
function saleReferenceFromUrl(page: Page): string {
	const reference = page.url().match(/SALE-\d{8}-[A-Z0-9]{8}/)?.[0];
	expect(
		reference,
		"the confirmation URL carries the sale reference",
	).toBeTruthy();
	return reference ?? "";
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

/** tRPC v11 error envelope (the HTTP status is not authoritative). */
function trpcErrorCode(body: unknown): string | undefined {
	const error = (body as { error?: { data?: { code?: string } } })?.error;
	return error?.data?.code;
}

/**
 * Customer online checkout with the mock payment provider, mirroring
 * online-checkout.spec.ts. Returns the sale reference and leaves the page on
 * the paid order detail.
 */
async function buyOnline(page: Page, phone: string): Promise<string> {
	await ensureAvailableStock({
		sku: SKU,
		branchName: MAIN_BRANCH,
		minimum: MIN_AVAILABLE,
	});

	await page.goto(PRODUCT_PATH);
	await expect(page.getByRole("heading", { name: PRODUCT_NAME })).toBeVisible();
	await page.getByLabel("Branch").selectOption({ label: MAIN_BRANCH });

	await page.getByRole("button", { name: "Add to bag" }).click();
	await page.getByRole("link", { name: "View bag" }).click();
	await expect(page).toHaveURL(/\/cart$/);
	await expect(page.getByText("1 item in your bag")).toBeVisible();

	await page.getByRole("link", { name: "Go to checkout" }).click();
	await expect(page).toHaveURL(/\/checkout$/);
	await page
		.getByLabel("Branch", { exact: true })
		.selectOption({ label: MAIN_BRANCH });
	await page.getByLabel("Full name").fill("E2E Returns Customer");
	await page.getByLabel("Phone").fill(phone);
	await page.getByRole("button", { name: "Place order" }).click();

	await expect(page).toHaveURL(/\/checkout\/SALE-/);
	const reference = saleReferenceFromUrl(page);
	await expect(page.getByRole("heading", { name: reference })).toBeVisible();

	await expect(
		page.getByText("Awaiting payment", { exact: true }),
	).toBeVisible();
	await page.getByRole("button", { name: "Pay now (test mode)" }).click();
	await expect(
		page.getByRole("heading", { name: "Payment received" }),
	).toBeVisible();

	return reference;
}

/** Staff marks a PAID online sale COMPLETED (collected), which enables returns. */
async function completeSaleAsStaff(
	browser: import("@playwright/test").Browser,
	saleId: string,
): Promise<void> {
	const context = await browser.newContext({ storageState: STAFF_STATE });
	try {
		const response = await context.request.post(
			`${API_URL}/trpc/sales.complete`,
			{ data: { saleId } },
		);
		expect(
			response.ok(),
			`sales.complete failed: ${response.status()} ${await response.text()}`,
		).toBeTruthy();
	} finally {
		await context.close();
	}
}

/**
 * From the order detail, request a return of the single line, quantity 1.
 * Returns the RET- reference shown by the confirmation.
 */
async function requestReturn(
	page: Page,
	saleReference: string,
	options: { condition?: "Sellable" | "Damaged"; reason: string },
): Promise<string> {
	await page.goto(`/checkout/${saleReference}`);
	await expect(
		page.getByRole("heading", { name: saleReference }),
	).toBeVisible();

	await page.getByRole("button", { name: "Return or exchange" }).click();
	const dialog = page.getByRole("dialog", { name: "Return or exchange" });
	await expect(dialog).toBeVisible();

	await dialog
		.getByRole("checkbox", { name: new RegExp(`^Return ${PRODUCT_NAME}`) })
		.check();

	if (options.condition === "Damaged") {
		await dialog
			.getByLabel(`Condition for ${SKU}`)
			.selectOption({ label: "Damaged" });
		// Damaged garments can never be restocked.
		await expect(
			dialog.getByRole("checkbox", { name: `Restock ${SKU}` }),
		).toBeDisabled();
	}

	await dialog.getByLabel("Reason for return").fill(options.reason);
	await dialog.getByRole("button", { name: "Request return" }).click();

	const status = dialog.getByRole("status");
	await expect(status).toContainText("requested");
	const reference = (await status.innerText()).match(
		/RET-\d{8}-[A-Z0-9]{8}/,
	)?.[0];
	expect(
		reference,
		"the request confirmation carries a return reference",
	).toBeTruthy();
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

test("customer return of a sellable item is restocked and refunded", async ({
	page,
	browser,
}) => {
	const saleReference = await buyOnline(page, "+254700000011");
	const sale = await saleByReference(saleReference);
	await completeSaleAsStaff(browser, sale.id);

	// Snapshot after the sale consumed one unit: receiving a sellable return
	// must add exactly that unit back.
	const beforeReturn = await inventorySnapshot({
		sku: SKU,
		branchName: MAIN_BRANCH,
	});

	const returnReference = await requestReturn(page, saleReference, {
		reason: "The colour does not match the photos",
	});
	const requested = await returnByReference(returnReference);
	const refundTotal = requested.items.reduce(
		(sum, item) => sum + item.refundMinor,
		0,
	);

	// Customer: the request is visible as REQUESTED.
	await page.goto("/account/returns");
	const customerCard = page.getByRole("article", { name: returnReference });
	await expect(customerCard).toBeVisible();
	await expect(
		customerCard.getByText("Requested", { exact: true }),
	).toBeVisible();

	// Staff: approve -> receive -> complete.
	const staffContext = await browser.newContext({ storageState: STAFF_STATE });
	const staffPage = await staffContext.newPage();
	try {
		const dialog = await openStaffReturn(staffPage, returnReference);

		await runStaffAction(dialog, "Approve");
		await expect(dialog.getByText("Approved", { exact: true })).toBeVisible();

		await runStaffAction(dialog, "Receive items");
		await expect(dialog.getByText("Received", { exact: true })).toBeVisible();

		await runStaffAction(dialog, "Complete and refund", async (fieldset) => {
			await expect(fieldset.getByText("Total refund")).toBeVisible();
			await expect(
				fieldset.getByText(formatKes(refundTotal)).first(),
			).toBeVisible();
		});
		await expect(dialog.getByText("Completed", { exact: true })).toBeVisible();
	} finally {
		await staffContext.close();
	}

	// PostgreSQL: COMPLETED, one refund, one RETURN_RESTOCK movement.
	const detail = await returnByReference(returnReference);
	expect(detail.status).toBe("COMPLETED");
	expect(detail.saleReference).toBe(saleReference);
	expect(detail.items).toHaveLength(1);
	const item = detail.items[0];
	expect(item).toMatchObject({
		sku: SKU,
		quantity: 1,
		condition: "SELLABLE",
		restock: true,
	});
	expect(detail.refunds).toHaveLength(1);
	expect(detail.refunds[0]?.amountMinor).toBe(item?.refundMinor);
	expect(detail.refunds[0]?.amountMinor).toBe(refundTotal);
	expect(detail.movements).toHaveLength(1);
	expect(detail.movements[0]).toMatchObject({
		movementType: "ADJUSTMENT",
		reasonCode: "RETURN_RESTOCK",
		quantityDelta: 1,
		sku: SKU,
	});

	const afterReturn = await inventorySnapshot({
		sku: SKU,
		branchName: MAIN_BRANCH,
	});
	expect(afterReturn.onHand).toBe(beforeReturn.onHand + 1);
	expect(afterReturn.reserved).toBe(beforeReturn.reserved);

	// Customer: the final status after the staff completed the refund.
	await page.goto("/account/returns");
	await expect(
		page
			.getByRole("article", { name: returnReference })
			.getByText("Completed", { exact: true }),
	).toBeVisible();
});

test("damaged return is refunded without restocking", async ({
	page,
	browser,
}) => {
	const saleReference = await buyOnline(page, "+254700000012");
	const sale = await saleByReference(saleReference);
	await completeSaleAsStaff(browser, sale.id);

	const beforeReturn = await inventorySnapshot({
		sku: SKU,
		branchName: MAIN_BRANCH,
	});

	const returnReference = await requestReturn(page, saleReference, {
		condition: "Damaged",
		reason: "The seam came apart after one wear",
	});

	const staffContext = await browser.newContext({ storageState: STAFF_STATE });
	const staffPage = await staffContext.newPage();
	try {
		const dialog = await openStaffReturn(staffPage, returnReference);
		await runStaffAction(dialog, "Approve");
		await runStaffAction(dialog, "Receive items");
		await runStaffAction(dialog, "Complete and refund");
		await expect(dialog.getByText("Completed", { exact: true })).toBeVisible();
	} finally {
		await staffContext.close();
	}

	// PostgreSQL: damaged items never re-enter stock, but the refund completes.
	const detail = await returnByReference(returnReference);
	expect(detail.status).toBe("COMPLETED");
	expect(detail.items).toHaveLength(1);
	expect(detail.items[0]).toMatchObject({
		sku: SKU,
		quantity: 1,
		condition: "DAMAGED",
		restock: false,
	});
	expect(detail.refunds).toHaveLength(1);
	expect(detail.refunds[0]?.amountMinor).toBe(detail.items[0]?.refundMinor);
	expect(detail.movements).toEqual([]);

	const afterReturn = await inventorySnapshot({
		sku: SKU,
		branchName: MAIN_BRANCH,
	});
	expect(afterReturn).toEqual(beforeReturn);
});

test("only the owner or staff can act, and a rejected return cannot be received", async ({
	page,
	browser,
}) => {
	const saleReference = await buyOnline(page, "+254700000013");
	const sale = await saleByReference(saleReference);
	await completeSaleAsStaff(browser, sale.id);

	const returnReference = await requestReturn(page, saleReference, {
		reason: "It does not fit",
	});
	const detail = await returnByReference(returnReference);

	// The owning customer cannot approve their own return.
	const approve = await page.request.post(`${API_URL}/trpc/returns.approve`, {
		data: { returnId: detail.id },
	});
	expect(trpcErrorCode(await approve.json())).toBe("FORBIDDEN");

	// A different customer cannot read it (returns.mine is scoped by
	// customer profile; returns.get requires ownership or a staff role).
	const otherCustomer = await playwrightRequest.newContext({
		baseURL: API_URL,
	});
	try {
		const signUp = await otherCustomer.post("/api/auth/sign-up/email", {
			data: {
				email: `e2e-returns-other-${Date.now()}@example.test`,
				password: PASSWORD,
				name: "E2E Other Customer",
			},
			headers: { Origin: WEB_ORIGIN },
		});
		expect(
			signUp.ok(),
			`second customer sign-up failed: ${signUp.status()}`,
		).toBeTruthy();

		const mine = await otherCustomer.get(
			`/trpc/returns.mine?input=${encodeURIComponent(
				JSON.stringify({ limit: 50, offset: 0 }),
			)}`,
		);
		expect(await mine.json()).toMatchObject({ result: { data: [] } });

		const get = await otherCustomer.get(
			`/trpc/returns.get?input=${encodeURIComponent(
				JSON.stringify({ returnId: detail.id }),
			)}`,
		);
		expect(trpcErrorCode(await get.json())).toBe("FORBIDDEN");
	} finally {
		await otherCustomer.dispose();
	}

	// Staff rejects it; a rejected return offers no receive action and the
	// API refuses the transition.
	const staffContext = await browser.newContext({ storageState: STAFF_STATE });
	try {
		const staffPage = await staffContext.newPage();
		const dialog = await openStaffReturn(staffPage, returnReference);
		await runStaffAction(dialog, "Reject", async (fieldset) => {
			await fieldset
				.getByLabel("Reason for rejection")
				.fill("Return window has passed");
		});
		await expect(dialog.getByText("Rejected", { exact: true })).toBeVisible();
		await expect(
			dialog.getByRole("button", { name: "Receive items" }),
		).toHaveCount(0);

		const receive = await staffContext.request.post(
			`${API_URL}/trpc/returns.receive`,
			{ data: { returnId: detail.id } },
		);
		expect(trpcErrorCode(await receive.json())).toBe("CONFLICT");
	} finally {
		await staffContext.close();
	}

	const rejected = await returnByReference(returnReference);
	expect(rejected.status).toBe("REJECTED");
	expect(rejected.refunds).toEqual([]);

	await page.goto("/account/returns");
	await expect(
		page
			.getByRole("article", { name: returnReference })
			.getByText("Rejected", { exact: true }),
	).toBeVisible();
});
