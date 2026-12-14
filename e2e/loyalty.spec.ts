import { readFileSync } from "node:fs";

import {
	type Browser,
	expect,
	type Locator,
	type Page,
	test,
} from "@playwright/test";

import {
	activeLoyaltyRule,
	ensureCustomerProfile,
	LOYALTY_CUSTOMER_IDENTITY_FILE,
	type LoyaltyCustomerIdentity,
	type LoyaltySnapshot,
	loyaltyEntriesForSale,
	loyaltySnapshotByPhone,
} from "./loyalty-db";
import { ensureAvailableStock, saleByReference } from "./sales-db";

/**
 * Loyalty E2E against the real stack: POS attach/earn/redeem -> tRPC ->
 * PostgreSQL -> the customer's account page.
 *
 * The dev database persists and the loyalty ledger is append-only, so specs
 * never delete entries: they snapshot the account before a flow and assert
 * deltas scoped to the sale reference and `EARN:`/`REDEEM:` idempotency keys.
 * The file runs serially because every test shares one customer account and
 * asserts exact balance deltas.
 */

test.use({ storageState: "e2e/.auth/customer.json" });
test.describe.configure({ mode: "serial" });

const MAIN_BRANCH = "Jamcas Boutique - Main Branch";
const STAFF_STATE = "e2e/.auth/staff.json";
const WEB_ORIGIN = process.env.E2E_WEB_ORIGIN ?? "http://localhost:3001";
const SKU = "JB-DR-001-L-EMR";
const SEARCH_TERM = "JB-DR-001";
/** Enough for the sales made by the earning, balance top-up and redemption flows. */
const MIN_AVAILABLE = 6;

const pointsFormatter = new Intl.NumberFormat("en-KE");

/** Same display format as the loyalty UI (`formatPoints`). */
function formatPoints(points: number): string {
	return pointsFormatter.format(Math.trunc(points));
}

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

function customerIdentity(): LoyaltyCustomerIdentity {
	return JSON.parse(
		readFileSync(LOYALTY_CUSTOMER_IDENTITY_FILE, "utf8"),
	) as LoyaltyCustomerIdentity;
}

/**
 * Work as staff in a separate browser context. The spec's own `page` keeps the
 * saved customer session so the same test can check both sides.
 */
async function withStaffPage<T>(
	browser: Browser,
	run: (staffPage: Page) => Promise<T>,
): Promise<T> {
	const context = await browser.newContext({
		storageState: STAFF_STATE,
		baseURL: WEB_ORIGIN,
	});
	const staffPage = await context.newPage();
	try {
		return await run(staffPage);
	} finally {
		await context.close();
	}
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

/** Attach the seeded loyalty customer by phone through the POS lookup. */
async function attachCustomer(
	page: Page,
	identity: LoyaltyCustomerIdentity,
): Promise<Locator> {
	await page.getByLabel("Customer phone").fill(identity.phone);
	await page.getByRole("button", { name: "Find customer" }).click();

	const results = page.getByRole("list", { name: "Customer search results" });
	await expect(results).toBeVisible();
	const match = results.getByRole("button", {
		name: new RegExp(identity.fullName),
	});
	await expect(match).toBeVisible();
	await match.click();

	const section = page.getByRole("region", { name: "Customer & loyalty" });
	await expect(section.getByText(identity.fullName)).toBeVisible();
	await expect(section.getByLabel("Points to redeem")).toBeVisible();
	return section;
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

/**
 * Complete a cash POS sale for the loyalty customer and return its
 * reference. Used by the earning spec and to top up the balance before a
 * redemption when the persisted account has too few points.
 */
async function completeCustomerCashSale(
	browser: Browser,
	identity: LoyaltyCustomerIdentity,
): Promise<string> {
	await ensureAvailableStock({
		sku: SKU,
		branchName: MAIN_BRANCH,
		minimum: MIN_AVAILABLE,
	});

	return await withStaffPage(browser, async (staffPage) => {
		await openPos(staffPage);
		await addVariantToSale(staffPage, SKU);
		await attachCustomer(staffPage, identity);

		await staffPage.getByRole("button", { name: "Exact amount" }).click();
		await expect(staffPage.getByTestId("payments-balance")).toHaveText("KES 0");
		await staffPage.getByRole("button", { name: /^Complete sale/ }).click();

		const receipt = receiptPanel(staffPage);
		await expect(receipt).toBeVisible();
		const reference = await receiptReference(receipt);
		await expect(receipt.getByText("Completed", { exact: true })).toBeVisible();
		return reference;
	});
}

/**
 * Ensure the account holds at least `minimum` points. The first run against a
 * fresh database starts from zero, so earn through a real sale when needed.
 */
async function ensureRedeemableBalance(
	browser: Browser,
	identity: LoyaltyCustomerIdentity,
	minimum: number,
): Promise<LoyaltySnapshot> {
	let snapshot = await loyaltySnapshotByPhone(identity.phone);
	for (
		let attempt = 0;
		snapshot.pointsBalance < minimum && attempt < 3;
		attempt++
	) {
		await completeCustomerCashSale(browser, identity);
		snapshot = await loyaltySnapshotByPhone(identity.phone);
	}
	expect(
		snapshot.pointsBalance,
		`the loyalty account has at least ${minimum} points to redeem`,
	).toBeGreaterThanOrEqual(minimum);
	return snapshot;
}

test("earning at POS posts an EARN entry and updates the balance", async ({
	page,
	browser,
}) => {
	const identity = customerIdentity();
	await ensureCustomerProfile(identity);
	const rule = await activeLoyaltyRule();
	const before = await loyaltySnapshotByPhone(identity.phone);

	let reference = "";
	let totalMinor = 0;
	await withStaffPage(browser, async (staffPage) => {
		await ensureAvailableStock({
			sku: SKU,
			branchName: MAIN_BRANCH,
			minimum: MIN_AVAILABLE,
		});
		await openPos(staffPage);
		await addVariantToSale(staffPage, SKU);
		await attachCustomer(staffPage, identity);

		totalMinor = parseKes(
			await staffPage.getByTestId("cart-total").innerText(),
		);
		expect(totalMinor).toBeGreaterThan(0);

		await staffPage.getByRole("button", { name: "Exact amount" }).click();
		await expect(staffPage.getByTestId("payments-balance")).toHaveText("KES 0");
		await staffPage.getByRole("button", { name: /^Complete sale/ }).click();

		const receipt = receiptPanel(staffPage);
		await expect(receipt).toBeVisible();
		reference = await receiptReference(receipt);
		await expect(receipt.getByText("Completed", { exact: true })).toBeVisible();
		await expect(receipt.getByText(/Cash · succeeded/)).toBeVisible();
	});

	const sale = await saleByReference(reference);
	expect(sale.status).toBe("COMPLETED");
	expect(sale.totalMinor).toBe(totalMinor);

	const expectedPoints =
		Math.floor(sale.totalMinor / 10_000) * rule.earnRatePointsPerHundred;
	expect(expectedPoints).toBeGreaterThan(0);

	// PostgreSQL: one EARN row keyed by the sale, and the projection moved by
	// exactly the ledger delta.
	const entries = await loyaltyEntriesForSale(sale.id);
	expect(entries).toHaveLength(1);
	expect(entries[0]).toMatchObject({
		type: "EARN",
		pointsDelta: expectedPoints,
		balanceAfter: before.pointsBalance + expectedPoints,
		idempotencyKey: `EARN:${sale.id}`,
		reason: `Earned on sale ${reference}`,
	});

	const after = await loyaltySnapshotByPhone(identity.phone);
	expect(after.pointsBalance).toBe(before.pointsBalance + expectedPoints);
	expect(after.transactionCount).toBe(before.transactionCount + 1);

	// The customer sees the new balance and the Earned ledger row.
	await page.goto("/account/loyalty");
	await expect(
		page.getByRole("heading", { name: "My loyalty points" }),
	).toBeVisible();
	const balanceSection = page.locator(
		'section[aria-labelledby="loyalty-balance-heading"]',
	);
	await expect(balanceSection).toContainText(formatPoints(after.pointsBalance));

	const entry = page
		.getByRole("listitem")
		.filter({ hasText: `Earned on sale ${reference}` });
	await expect(entry).toBeVisible();
	await expect(entry).toContainText(`+${formatPoints(expectedPoints)} points`);
	await expect(entry).toContainText(
		`Balance after ${formatPoints(after.pointsBalance)} points`,
	);
});

test("redeeming at POS records a LOYALTY payment and earns only on the cash remainder", async ({
	browser,
}) => {
	const identity = customerIdentity();
	await ensureCustomerProfile(identity);
	const rule = await activeLoyaltyRule();
	const before = await ensureRedeemableBalance(
		browser,
		identity,
		rule.minRedeemPoints,
	);

	const points = rule.minRedeemPoints;
	const loyaltyValueMinor = points * rule.redeemValueMinorPerPoint;

	let reference = "";
	await withStaffPage(browser, async (staffPage) => {
		await ensureAvailableStock({
			sku: SKU,
			branchName: MAIN_BRANCH,
			minimum: MIN_AVAILABLE,
		});
		await openPos(staffPage);
		await addVariantToSale(staffPage, SKU);
		await attachCustomer(staffPage, identity);

		const totalMinor = parseKes(
			await staffPage.getByTestId("cart-total").innerText(),
		);
		const cashMinor = totalMinor - loyaltyValueMinor;
		expect(cashMinor).toBeGreaterThan(0);

		await staffPage.getByLabel("Points to redeem").fill(String(points));
		await staffPage.getByLabel("Payment amount 1").fill(kesInput(cashMinor));

		const complete = staffPage.getByRole("button", { name: /^Complete sale/ });
		await expect(complete).toBeEnabled();
		await complete.click();

		const receipt = receiptPanel(staffPage);
		await expect(receipt).toBeVisible();
		reference = await receiptReference(receipt);
		await expect(receipt.getByText("Completed", { exact: true })).toBeVisible();
		await expect(receipt.getByText(/Loyalty points · succeeded/)).toBeVisible();
		await expect(receipt.getByText(/Cash · succeeded/)).toBeVisible();
	});

	const sale = await saleByReference(reference);
	expect(sale.status).toBe("COMPLETED");

	// One succeeded LOYALTY tender for the redeemed value, cash for the rest.
	const loyaltyPayment = sale.payments.find(
		(payment) => payment.method === "LOYALTY",
	);
	expect(loyaltyPayment).toMatchObject({
		status: "SUCCEEDED",
		amountMinor: loyaltyValueMinor,
	});
	const cashPayment = sale.payments.find(
		(payment) => payment.method === "CASH",
	);
	expect(cashPayment).toMatchObject({
		status: "SUCCEEDED",
		amountMinor: sale.totalMinor - loyaltyValueMinor,
	});

	const entries = await loyaltyEntriesForSale(sale.id);
	const redeem = entries.find((entry) => entry.type === "REDEEM");
	const earn = entries.find((entry) => entry.type === "EARN");

	// The debit is exactly the redeemed points, recorded before the award.
	expect(redeem).toMatchObject({
		pointsDelta: -points,
		balanceAfter: before.pointsBalance - points,
		idempotencyKey: `REDEEM:${sale.id}`,
	});

	// Earning excludes the loyalty tender: floor(cash remainder / 10,000)
	// times the active rate, not floor(total / 10,000).
	const expectedEarn =
		Math.floor((sale.totalMinor - loyaltyValueMinor) / 10_000) *
		rule.earnRatePointsPerHundred;
	const earnOnFullTotal =
		Math.floor(sale.totalMinor / 10_000) * rule.earnRatePointsPerHundred;
	expect(expectedEarn).toBeLessThan(earnOnFullTotal);
	expect(earn).toMatchObject({
		pointsDelta: expectedEarn,
		balanceAfter: before.pointsBalance - points + expectedEarn,
		idempotencyKey: `EARN:${sale.id}`,
	});

	// Net projection: redeemed debit plus the award on the cash remainder.
	const after = await loyaltySnapshotByPhone(identity.phone);
	expect(after.pointsBalance).toBe(
		before.pointsBalance - points + expectedEarn,
	);
});

test("POS rejects redemptions above the balance or below the minimum", async ({
	browser,
}) => {
	const identity = customerIdentity();
	await ensureCustomerProfile(identity);
	const rule = await activeLoyaltyRule();
	await ensureRedeemableBalance(browser, identity, rule.minRedeemPoints);

	await withStaffPage(browser, async (staffPage) => {
		await ensureAvailableStock({
			sku: SKU,
			branchName: MAIN_BRANCH,
			minimum: 1,
		});
		await openPos(staffPage);
		await addVariantToSale(staffPage, SKU);
		const loyaltySection = await attachCustomer(staffPage, identity);

		const snapshot = await loyaltySnapshotByPhone(identity.phone);
		const pointsInput = loyaltySection.getByLabel("Points to redeem");
		const complete = staffPage.getByRole("button", { name: /^Complete sale/ });

		// More points than the account holds.
		await pointsInput.fill(String(snapshot.pointsBalance + 1));
		await expect(
			loyaltySection
				.getByRole("alert")
				.filter({ hasText: "The customer does not have enough points." }),
		).toBeVisible();
		await expect(complete).toBeDisabled();

		// A positive amount below the 100-point redemption minimum.
		await pointsInput.fill(String(rule.minRedeemPoints - 1));
		await expect(
			loyaltySection.getByRole("alert").filter({
				hasText: `Redeem at least ${formatPoints(rule.minRedeemPoints)} points.`,
			}),
		).toBeVisible();
		await expect(complete).toBeDisabled();

		// A valid redemption clears the error and unblocks the sale.
		await pointsInput.fill(String(rule.minRedeemPoints));
		await expect(loyaltySection.getByRole("alert")).toHaveCount(0);
		await expect(complete).toBeEnabled();
	});
});
