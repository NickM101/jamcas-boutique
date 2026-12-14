import { expect, type Locator, type Page, test } from "@playwright/test";

import {
	PRIORITY_FEE_MINOR,
	reservationPriorityByReference,
} from "./priority-db";
import { ensureAvailableStock, saleByReference } from "./sales-db";
import { reservedQuantity } from "./staff-db";

/**
 * Paid priority fitting E2E against the real stack (PR-001/PR-002):
 *
 * - the customer books a fitting with the priority option, pays the fee
 *   through the test-mode provider and sees the paid state;
 * - staff see the same fee state on the reservation detail;
 * - cancelling more than 24h ahead refunds the fee and releases the stock
 *   hold exactly once;
 * - converting the paid reservation at the POS credits the fee once.
 *
 * The dev database persists between runs, so stock for the booked variant is
 * topped up through the audited helper first, every UI assertion is scoped to
 * the reservation reference and every DB assertion to the server-side rows of
 * that reservation. Dates start at least ten days ahead, which also makes the
 * 24h refund window deterministic.
 */

test.describe.configure({ mode: "serial", timeout: 180_000 });

test.use({ storageState: "e2e/.auth/customer.json" });

const MAIN_BRANCH = "Jamcas Boutique - Main Branch";
const STAFF_STATE = "e2e/.auth/staff.json";
const WEB_ORIGIN = process.env.E2E_WEB_ORIGIN ?? "http://localhost:3001";

// A seeded garment the other specs do not book, so this file never competes
// for the stock their reservations expect.
const STYLE_NUMBER = "JB-DR-002";
const PRODUCT_NAME = "Linen Wrap Dress";
const SKU = "JB-DR-002-S-SND";
const SIZE = "S";

type Booking = {
	reference: string;
	/** ISO instant of the booked slot (radio value). */
	slotInstant: string;
};

/** Reservation booked by the first test, reused by the staff test. */
let paidBooking: Booking | undefined;

/** Serial mode only reaches a test when the earlier ones passed. */
function completedBooking(booking: Booking | undefined): Booking {
	if (!booking) {
		throw new Error("E2E: the earlier serial test did not book a reservation");
	}
	return booking;
}

function pad(value: number) {
	return value.toString().padStart(2, "0");
}

function addDays(isoDate: string, days: number): string {
	const [year, month, day] = isoDate.split("-").map(Number);
	const date = new Date(
		Date.UTC(year ?? 0, (month ?? 1) - 1, (day ?? 1) + days),
	);
	return date.toISOString().slice(0, 10);
}

/** Weekday of a calendar date, 0 = Sunday (same convention as the API). */
function weekdayOf(isoDate: string): number {
	return new Date(`${isoDate}T00:00:00Z`).getUTCDay();
}

/** Calendar date the staff screen shows for an instant (browser-local). */
function localDateKey(isoInstant: string): string {
	const date = new Date(isoInstant);
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function escapeRegExp(value: string) {
	return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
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

type AvailabilityState = "open" | "empty" | "closed";

/** Wait for the availability query of the currently selected date to settle. */
async function waitForAvailability(page: Page): Promise<AvailabilityState> {
	const fittingTimes = page.getByRole("group", { name: "Fitting time" });

	for (let attempt = 0; attempt < 100; attempt += 1) {
		if (await fittingTimes.count()) {
			const enabled = page.locator(
				'input[name="fitting-slot"]:not([disabled])',
			);
			return (await enabled.count()) > 0 ? "open" : "empty";
		}
		if (await page.getByText(/closed on this date/i).count()) {
			return "closed";
		}
		if (await page.getByText(/No fitting times are left/i).count()) {
			return "empty";
		}
		await page.waitForTimeout(100);
	}

	throw new Error("Fitting availability did not settle");
}

/**
 * Book the first free slot 10-40 days out with the priority option checked,
 * pay the fee through the test-mode action and return the reservation.
 */
async function bookAndPayPriorityFitting(page: Page): Promise<Booking> {
	// The dev database persists: earlier reservations may hold all seeded
	// stock for this variant, so top it up (audited RECEIPT) before booking.
	await ensureAvailableStock({
		sku: SKU,
		branchName: MAIN_BRANCH,
		minimum: 1,
	});

	await page.goto(`/products/${STYLE_NUMBER}`);
	await expect(page.getByRole("heading", { name: PRODUCT_NAME })).toBeVisible();

	await page
		.getByRole("combobox", { name: "Branch" })
		.selectOption({ label: MAIN_BRANCH });
	await page.getByRole("button", { name: SIZE, exact: true }).click();
	await expect(
		page
			.getByText(new RegExp(`\\d+ available at ${escapeRegExp(MAIN_BRANCH)}`))
			.first(),
	).toBeVisible();

	const dateInput = page.getByLabel("Fitting date");
	const minDate = await dateInput.getAttribute("min");
	expect(minDate, "the fitting date input has a minimum date").toBeTruthy();

	for (let offset = 10; offset <= 40; offset += 1) {
		const date = addDays(minDate ?? "", offset);
		// Sunday is closed by default (branch_settings.closed_weekdays).
		if (weekdayOf(date) === 0) {
			continue;
		}

		await dateInput.fill(date);
		await page.waitForTimeout(50);
		if ((await waitForAvailability(page)) !== "open") {
			continue;
		}

		const slot = page
			.locator('label:has(input[name="fitting-slot"]:not([disabled]))')
			.first();
		const slotInstant = await slot.locator("input").getAttribute("value");
		if (!slotInstant) {
			continue;
		}
		await slot.click();

		await page.getByRole("spinbutton", { name: "Quantity" }).fill("1");
		const priority = page.getByRole("checkbox", { name: /Priority fitting/ });
		await priority.click();
		await expect(priority).toBeChecked();
		await page.getByRole("button", { name: "Reserve fitting" }).click();

		const panel = page.locator(
			"section[aria-labelledby=priority-payment-heading]",
		);
		await expect(
			panel.getByRole("heading", { name: "Priority fitting payment pending" }),
		).toBeVisible();
		// The pending panel carries the reservation reference and the fee.
		await expect(panel.getByText("KES 200", { exact: true })).toBeVisible();
		const reference = (await panel.innerText()).match(
			/RSV-\d{8}-[A-Z0-9]{8}/,
		)?.[0];
		expect(
			reference,
			"the payment panel shows a reservation reference",
		).toBeTruthy();

		await panel
			.getByRole("button", { name: "Pay priority fee (test mode)" })
			.click();
		await expect(
			panel.getByRole("heading", { name: "Priority fitting confirmed" }),
		).toBeVisible();
		await expect(
			panel.getByText("Priority fee received. Your fitting is confirmed."),
		).toBeVisible();

		return { reference: reference ?? "", slotInstant };
	}

	throw new Error("No bookable fitting slot found within the next 40 days");
}

/** Find a reservation in the staff list and open its detail dialog. */
async function openStaffReservation(
	staffPage: Page,
	booking: Booking,
): Promise<Locator> {
	await staffPage.goto("/staff/reservations");
	await expect(
		staffPage.getByRole("heading", { name: "Reservations", exact: true }),
	).toBeVisible();

	await staffPage.getByLabel("Branch").selectOption({ label: MAIN_BRANCH });
	await expect(staffPage.getByText(/\d+ loaded reservations/)).toBeVisible();
	await staffPage
		.getByLabel("Appointment date")
		.fill(localDateKey(booking.slotInstant));

	const card = staffPage.getByRole("article", { name: booking.reference });
	await expect(card).toBeVisible();
	await card
		.getByRole("button", { name: `View reservation ${booking.reference}` })
		.click();

	const dialog = staffPage.getByRole("dialog", {
		name: `Reservation ${booking.reference}`,
	});
	await expect(dialog).toBeVisible();
	return dialog;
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

test("priority booking pays the KES 200 fee and shows the paid state", async ({
	page,
}) => {
	const reservedBefore = await reservedQuantity({
		sku: SKU,
		branchName: MAIN_BRANCH,
	});

	const booking = await bookAndPayPriorityFitting(page);
	paidBooking = booking;

	// PostgreSQL: exactly one SUCCEEDED payment and a PAID fee.
	const snapshot = await reservationPriorityByReference(booking.reference);
	expect(snapshot.status).toBe("CONFIRMED");
	expect(snapshot.priorityFeeStatus).toBe("PAID");
	expect(snapshot.priorityFeeMinor).toBe(PRIORITY_FEE_MINOR);
	expect(snapshot.payments).toHaveLength(1);
	expect(snapshot.payments[0]).toMatchObject({
		status: "SUCCEEDED",
		amountMinor: PRIORITY_FEE_MINOR,
	});
	expect(snapshot.payments[0]?.paidAt).not.toBeNull();

	// The hold is still in place while the reservation is confirmed.
	expect(await reservedQuantity({ sku: SKU, branchName: MAIN_BRANCH })).toBe(
		reservedBefore + 1,
	);

	// The customer sees the fee amount and the Paid badge on the account page.
	await page.goto("/account/reservations");
	const card = page.getByRole("article", { name: booking.reference });
	await expect(card).toBeVisible();
	await expect(card.getByText("KES 200", { exact: true })).toBeVisible();
	await expect(card.getByText("Paid", { exact: true })).toBeVisible();
});

test("staff see the same priority fee state on the reservation detail", async ({
	browser,
}) => {
	const booking = completedBooking(paidBooking);

	const staffContext = await browser.newContext({
		storageState: STAFF_STATE,
		baseURL: WEB_ORIGIN,
	});
	const staffPage = await staffContext.newPage();

	try {
		const dialog = await openStaffReservation(staffPage, booking);
		await expect(
			dialog.getByText("Priority fitting", { exact: true }),
		).toBeVisible();
		await expect(dialog.getByText("KES 200", { exact: true })).toBeVisible();
		await expect(dialog.getByText("Paid", { exact: true })).toBeVisible();
	} finally {
		await staffContext.close();
	}
});

test("cancelling more than 24h ahead refunds the fee and releases stock once", async ({
	page,
}) => {
	const reservedBefore = await reservedQuantity({
		sku: SKU,
		branchName: MAIN_BRANCH,
	});

	const booking = await bookAndPayPriorityFitting(page);
	expect(await reservedQuantity({ sku: SKU, branchName: MAIN_BRANCH })).toBe(
		reservedBefore + 1,
	);

	await page.goto("/account/reservations");
	const card = page.getByRole("article", { name: booking.reference });
	await expect(card).toBeVisible();
	await expect(card.getByText("Paid", { exact: true })).toBeVisible();

	// Explicit two-step cancellation.
	await card
		.getByRole("button", {
			name: `Cancel reservation ${booking.reference}`,
		})
		.click();
	const confirm = card.getByRole("group", {
		name: `Confirm cancellation of ${booking.reference}`,
	});
	await expect(confirm).toBeVisible();
	await confirm
		.getByRole("button", {
			name: `Confirm cancellation of ${booking.reference}`,
		})
		.click();

	await expect(card.getByText("Cancelled", { exact: true })).toBeVisible();
	await expect(card.getByText("Refunded", { exact: true })).toBeVisible();

	// The hold is released exactly once: the projection returns to its
	// pre-booking value instead of dropping below it.
	expect(await reservedQuantity({ sku: SKU, branchName: MAIN_BRANCH })).toBe(
		reservedBefore,
	);

	// PostgreSQL: the payment was refunded (not left SUCCEEDED), the fee is
	// REFUNDED, every allocation is released and the audit trail records a
	// single cancellation.
	const snapshot = await reservationPriorityByReference(booking.reference);
	expect(snapshot.status).toBe("CANCELLED");
	expect(snapshot.priorityFeeStatus).toBe("REFUNDED");
	expect(snapshot.payments).toHaveLength(1);
	expect(snapshot.payments[0]).toMatchObject({ status: "REFUNDED" });
	expect(snapshot.payments[0]?.refundedAt).not.toBeNull();
	expect(snapshot.payments[0]?.refundReference).toMatch(/^REFUND-PENDING:/);
	expect(snapshot.itemStatuses).toEqual(["RELEASED"]);
	expect(snapshot.allocations.length).toBeGreaterThan(0);
	expect(
		snapshot.allocations.every((allocation) => allocation.releasedAt),
	).toBe(true);
	expect(
		snapshot.history.filter((entry) => entry.toStatus === "CANCELLED"),
	).toHaveLength(1);
});

test("converting a paid priority reservation credits the fee to the sale once", async ({
	page,
	browser,
}) => {
	const booking = await bookAndPayPriorityFitting(page);
	const before = await reservationPriorityByReference(booking.reference);
	expect(before.priorityFeeStatus).toBe("PAID");

	const staffContext = await browser.newContext({
		storageState: STAFF_STATE,
		baseURL: WEB_ORIGIN,
	});
	const staffPage = await staffContext.newPage();

	try {
		// The POS screen prefills the held items from the reservation.
		await staffPage.goto(`/staff/sales?reservation=${before.id}`);
		await expect(
			staffPage.getByRole("heading", { name: "Point of sale" }),
		).toBeVisible();
		await expect(
			staffPage.getByRole("region", { name: "Reservation conversion" }),
		).toContainText(`Reservation ${booking.reference}`);
		await expect(staffPage.getByTestId(`line-total-${SKU}`)).toBeVisible();

		const totalMinor = parseKes(
			await staffPage.getByTestId("cart-total").innerText(),
		);
		expect(totalMinor).toBeGreaterThan(PRIORITY_FEE_MINOR);

		// The fee is applied as tender by the server, so the cashier only
		// takes the remainder in cash.
		await staffPage
			.getByLabel("Payment amount 1")
			.fill(kesInput(totalMinor - PRIORITY_FEE_MINOR));
		await staffPage.getByRole("button", { name: /^Complete sale/ }).click();

		const receipt = receiptPanel(staffPage);
		await expect(receipt).toBeVisible();
		await expect(receipt.getByText("Completed", { exact: true })).toBeVisible();
		const saleReference = await receiptReference(receipt);

		// PostgreSQL: the priority fee is credited exactly once as tender.
		const sale = await saleByReference(saleReference);
		expect(sale.status).toBe("COMPLETED");
		expect(sale.totalMinor).toBe(totalMinor);
		expect(sale.priorityCreditMinor).toBe(PRIORITY_FEE_MINOR);
		expect(sale.amountPaidMinor).toBe(totalMinor);
		expect(sale.payments).toHaveLength(1);
		expect(
			sale.payments.reduce((sum, payment) => sum + payment.amountMinor, 0) +
				sale.priorityCreditMinor,
		).toBe(totalMinor);

		const after = await reservationPriorityByReference(booking.reference);
		expect(after.status).toBe("COMPLETED");
		expect(after.priorityFeeStatus).toBe("CREDITED");
		expect(after.payments).toHaveLength(1);
		expect(after.payments[0]).toMatchObject({ status: "CREDITED" });
		expect(after.payments[0]?.creditedAt).not.toBeNull();
		expect(after.itemStatuses).toEqual(["CONSUMED"]);

		// The customer sees the credited fee on the account page.
		await page.goto("/account/reservations");
		const card = page.getByRole("article", { name: booking.reference });
		await expect(card.getByText("Credited", { exact: true })).toBeVisible();
	} finally {
		await staffContext.close();
	}

	// Release the hold left by the first test so repeated runs do not keep
	// reserved stock growing on the shared dev database.
	const leftover = completedBooking(paidBooking);
	await page.goto("/account/reservations");
	const leftoverCard = page.getByRole("article", { name: leftover.reference });
	await expect(leftoverCard).toBeVisible();
	await leftoverCard
		.getByRole("button", {
			name: `Cancel reservation ${leftover.reference}`,
		})
		.click();
	const leftoverConfirm = leftoverCard.getByRole("group", {
		name: `Confirm cancellation of ${leftover.reference}`,
	});
	await expect(leftoverConfirm).toBeVisible();
	await leftoverConfirm
		.getByRole("button", {
			name: `Confirm cancellation of ${leftover.reference}`,
		})
		.click();
	await expect(
		leftoverCard.getByText("Refunded", { exact: true }),
	).toBeVisible();

	// Leave the shared customer inbox clean for the notifications project.
	await page.goto("/account/notifications");
	const markAll = page.getByRole("button", { name: "Mark all read" });
	await expect(markAll).toBeEnabled();
	await markAll.click();
	await expect(page.getByText("0 unread", { exact: true })).toBeVisible();
});
