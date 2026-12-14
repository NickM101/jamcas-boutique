import { expect, type Locator, type Page, test } from "@playwright/test";

import {
	notificationByDedupeKey,
	notificationsForEntity,
	reservationIdByReference,
} from "./notifications-db";
import { ensureAvailableStock, saleByReference } from "./sales-db";

/**
 * Notification inbox E2E (N-004) against the real stack:
 *
 * - a customer booking creates the RESERVATION_CONFIRMED inbox notice and the
 *   header bell's unread badge;
 * - the same booking creates the STAFF_NEW_RESERVATION notice for the branch's
 *   staff, visible in their own inbox;
 * - a paid online sale creates the SALE_PAID notice.
 *
 * The dev database persists and the setup creates fresh auth users per run, so
 * specs scope UI assertions to the reservation/sale reference and DB assertions
 * to the server-side dedupe key. The reservation test cancels its booking at
 * the end: that releases the stock hold and gives the bulk "Mark all read"
 * action a fresh unread notice, so the spec does not depend on leftovers from
 * other projects (which may still be present and inflate the unread count).
 */

test.describe.configure({ mode: "serial", timeout: 180_000 });

test.use({ storageState: "e2e/.auth/customer.json" });

const MAIN_BRANCH = "Jamcas Boutique - Main Branch";
const ANNEX_BRANCH = "Jamcas Boutique - Annex Branch";
const STAFF_STATE = "e2e/.auth/staff.json";
const WEB_ORIGIN = process.env.E2E_WEB_ORIGIN ?? "http://localhost:3001";

const STYLE_NUMBER = "JB-DR-001";
const PRODUCT_NAME = "Aurora Maxi Dress";

const SALE_SKU = "JB-AC-001-OS-GLD";
const SALE_PRODUCT_PATH = "/products/JB-AC-001";
const SALE_PRODUCT_NAME = "Beaded Clutch";

/** Reference of the reservation booked by the first test, reused by the staff test. */
let reservationReference = "";

/* ------------------------------------------------------------------ */
/* Booking helpers (storefront flow, mirroring the reservation spec)   */
/* ------------------------------------------------------------------ */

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

function escapeRegExp(value: string) {
	return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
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

/** Book the first free slot 10-40 days out and return the reservation reference. */
async function bookFitting(page: Page): Promise<string> {
	// The dev database persists: earlier reservations may hold all seeded stock
	// for this variant, so top it up (audited RECEIPT) before booking.
	await ensureAvailableStock({
		sku: "JB-DR-001-S-EMR",
		branchName: MAIN_BRANCH,
		minimum: 1,
	});
	await page.goto(`/products/${STYLE_NUMBER}`);
	await expect(page.getByRole("heading", { name: PRODUCT_NAME })).toBeVisible();

	await page
		.getByRole("combobox", { name: "Branch" })
		.selectOption({ label: MAIN_BRANCH });
	await page.getByRole("button", { name: "S", exact: true }).click();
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
		await slot.click();
		// The add-to-bag stepper also exposes a "Quantity" label, so target the
		// fitting quantity input by role instead of by label text.
		await page.getByRole("spinbutton", { name: "Quantity" }).fill("1");
		await page.getByRole("button", { name: "Reserve fitting" }).click();

		await expect(
			page.getByRole("heading", { name: "Fitting reserved" }),
		).toBeVisible();

		const confirmationText = await page
			.locator("section[aria-labelledby=booking-confirmation-heading]")
			.innerText();
		const reference = confirmationText.match(/RSV-\d{8}-[A-Z0-9]{8}/)?.[0];
		expect(
			reference,
			"the confirmation shows a reservation reference",
		).toBeTruthy();
		return reference ?? "";
	}

	throw new Error("No bookable fitting slot found within the next 40 days");
}

/* ------------------------------------------------------------------ */
/* Online checkout helpers (mirroring the online-checkout spec)        */
/* ------------------------------------------------------------------ */

async function addToBag(page: Page) {
	await page.goto(SALE_PRODUCT_PATH);
	await expect(
		page.getByRole("heading", { name: SALE_PRODUCT_NAME }),
	).toBeVisible();
	await page.getByLabel("Branch").selectOption({ label: ANNEX_BRANCH });

	await page.getByRole("button", { name: "Add to bag" }).click();
	await page.getByRole("link", { name: "View bag" }).click();
	await expect(page).toHaveURL(/\/cart$/);
	await expect(page.getByText("1 item in your bag")).toBeVisible();
}

/** Fill checkout and return the sale reference from the confirmation URL. */
async function placeOrder(page: Page): Promise<string> {
	await page.getByRole("link", { name: "Go to checkout" }).click();
	await expect(page).toHaveURL(/\/checkout$/);

	await page
		.getByLabel("Branch", { exact: true })
		.selectOption({ label: ANNEX_BRANCH });
	await page.getByLabel("Full name").fill("E2E Notifications Customer");
	await page.getByLabel("Phone").fill("+254700000001");
	await page.getByRole("button", { name: "Place order" }).click();

	await expect(page).toHaveURL(/\/checkout\/SALE-/);
	const reference = page.url().match(/SALE-\d{8}-[A-Z0-9]{8}/)?.[0];
	expect(
		reference,
		"the confirmation URL carries the sale reference",
	).toBeTruthy();
	await expect(
		page.getByRole("heading", { name: reference ?? "" }),
	).toBeVisible();
	return reference ?? "";
}

/* ------------------------------------------------------------------ */
/* Inbox helpers                                                       */
/* ------------------------------------------------------------------ */

function bell(page: Page): Locator {
	// Scope to the header: the inbox page also has a "Notifications" tab link.
	return page.locator("header").getByRole("link", { name: /^Notifications/ });
}

/** Unread count from the bell's accessible label ("Notifications, 3 unread"). */
async function bellUnreadCount(page: Page): Promise<number> {
	const label = await bell(page).getAttribute("aria-label");
	return Number(/Notifications, (\d+) unread/.exec(label ?? "")?.[1] ?? 0);
}

/** Bulk mark-read and assert the header badge disappears. */
async function markAllRead(page: Page) {
	const markAll = page.getByRole("button", { name: "Mark all read" });
	await expect(markAll).toBeEnabled();
	await markAll.click();
	await expect(markAll).toBeDisabled();
	await expect(page.getByText("0 unread", { exact: true })).toBeVisible();
	await expect(bell(page)).toHaveAttribute("aria-label", "Notifications");
}

/* ------------------------------------------------------------------ */
/* Specs                                                               */
/* ------------------------------------------------------------------ */

test("reservation confirmation is unread and the bell badge clears", async ({
	page,
}) => {
	reservationReference = await bookFitting(page);

	await page.goto("/account/notifications");
	await expect(
		page.getByRole("heading", { name: "Notifications", exact: true }),
	).toBeVisible();
	await expect(bell(page)).toBeVisible();

	const card = page
		.getByRole("article", { name: "Reservation confirmed" })
		.filter({ hasText: reservationReference });
	await expect(card).toBeVisible();
	await expect(card.getByText("Unread", { exact: true })).toBeVisible();

	const unreadBefore = await bellUnreadCount(page);
	expect(unreadBefore).toBeGreaterThan(0);

	// PostgreSQL: the inbox row exists, unread, under the server-side key.
	const reservationId = await reservationIdByReference(reservationReference);
	const dedupeKey = `RESERVATION_CONFIRMED:${reservationId}`;
	const row = await notificationByDedupeKey(dedupeKey);
	expect(row).toMatchObject({
		type: "RESERVATION_CONFIRMED",
		entityType: "RESERVATION",
		entityId: reservationId,
		readAt: null,
	});

	await card.getByRole("button", { name: "Mark read" }).click();
	await expect(card.getByText("Unread", { exact: true })).toBeHidden();
	await expect.poll(() => bellUnreadCount(page)).toBe(unreadBefore - 1);
	expect((await notificationByDedupeKey(dedupeKey))?.readAt).not.toBeNull();

	// Cancelling releases the hold and posts a fresh unread notice, so the
	// bulk action below always has something to clear.
	await page.goto("/account/reservations");
	const reservationCard = page.getByRole("article", {
		name: reservationReference,
	});
	await reservationCard
		.getByRole("button", {
			name: `Cancel reservation ${reservationReference}`,
		})
		.click();
	const confirm = reservationCard.getByRole("group", {
		name: `Confirm cancellation of ${reservationReference}`,
	});
	await expect(confirm).toBeVisible();
	await confirm
		.getByRole("button", {
			name: `Confirm cancellation of ${reservationReference}`,
		})
		.click();
	await expect(
		reservationCard.getByText("Cancelled", { exact: true }),
	).toBeVisible();

	await page.goto("/account/notifications");
	await expect(
		page
			.getByRole("article", { name: "Reservation cancelled" })
			.filter({ hasText: reservationReference }),
	).toBeVisible();

	await markAllRead(page);
});

test("staff inbox shows the new reservation notice", async ({ browser }) => {
	expect(
		reservationReference,
		"the reservation test booked a reference",
	).toBeTruthy();

	const staffContext = await browser.newContext({
		storageState: STAFF_STATE,
		baseURL: WEB_ORIGIN,
	});
	const staffPage = await staffContext.newPage();

	try {
		await staffPage.goto("/account/notifications");
		await expect(
			staffPage.getByRole("heading", { name: "Notifications", exact: true }),
		).toBeVisible();

		const card = staffPage
			.getByRole("article", { name: "New reservation" })
			.filter({ hasText: reservationReference });
		await expect(card).toBeVisible();
		await expect(card.getByText("Unread", { exact: true })).toBeVisible();

		// PostgreSQL: the staff notice is addressed to a real staff user and
		// points at the same reservation entity.
		const reservationId = await reservationIdByReference(reservationReference);
		const notices = await notificationsForEntity("RESERVATION", reservationId);
		const staffNotice = notices.find(
			(notice) => notice.type === "STAFF_NEW_RESERVATION",
		);
		expect(staffNotice?.recipientUserId).toBeTruthy();

		await markAllRead(staffPage);
	} finally {
		await staffContext.close();
	}
});

test("paid online sale adds an unread SALE_PAID notice", async ({ page }) => {
	await ensureAvailableStock({
		sku: SALE_SKU,
		branchName: ANNEX_BRANCH,
		minimum: 4,
	});

	await addToBag(page);
	const reference = await placeOrder(page);

	await expect(
		page.getByText("Awaiting payment", { exact: true }),
	).toBeVisible();
	await page.getByRole("button", { name: "Pay now (test mode)" }).click();
	await expect(
		page.getByRole("heading", { name: "Payment received" }),
	).toBeVisible();

	await page.goto("/account/notifications");
	const card = page
		.getByRole("article", { name: "Payment received" })
		.filter({ hasText: reference });
	await expect(card).toBeVisible();
	await expect(card.getByText("Unread", { exact: true })).toBeVisible();

	// PostgreSQL: one SALE_PAID row for this sale, unread.
	const sale = await saleByReference(reference);
	const row = await notificationByDedupeKey(`SALE_PAID:${sale.id}`);
	expect(row).toMatchObject({
		type: "SALE_PAID",
		entityType: "SALE",
		entityId: sale.id,
		readAt: null,
	});

	await markAllRead(page);
});
