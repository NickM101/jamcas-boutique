import { expect, type Locator, type Page, test } from "@playwright/test";

import { ensureLeadBranchStock } from "./sales-db";
import { reservedQuantity } from "./staff-db";

/**
 * Full reservation lifecycle E2E across two authenticated actors:
 *
 * - customer books through the storefront product page;
 * - staff (OWNER) prepares and completes the fitting, or the customer cancels;
 * - the stock hold is checked on the staff inventory screen and directly in
 *   PostgreSQL (`inventory.quantity_reserved`).
 *
 * Dates start at least ten days ahead and the slot is discovered from
 * `reservations.availability`, so repeated runs against a dirty database keep
 * working without deleting anyone else's data.
 */
test.describe.configure({ mode: "serial", timeout: 180_000 });

test.use({ storageState: "e2e/.auth/customer.json" });

const MAIN_BRANCH = "Jamcas Boutique - Main Branch";
const STAFF_STATE = "e2e/.auth/staff.json";
const WEB_ORIGIN = process.env.E2E_WEB_ORIGIN ?? "http://localhost:3001";
const STYLE_NUMBER = "JB-DR-001";
const PRODUCT_NAME = "Aurora Maxi Dress";

type SeedSize = "S" | "M" | "L";

/** Seeded SKUs for JB-DR-001, matching the size chips on the product page. */
const SKU_BY_SIZE: Record<SeedSize, string> = {
	S: "JB-DR-001-S-EMR",
	M: "JB-DR-001-M-EMR",
	L: "JB-DR-001-L-EMR",
};

type Booking = {
	reference: string;
	/** Fitting date as entered, `YYYY-MM-DD` in the branch timezone. */
	date: string;
	/** ISO instant of the booked slot (radio value). */
	slotInstant: string;
	/** Local slot time label, e.g. `09:00`. */
	slotTime: string;
	/** Remaining capacity shown before booking. */
	remainingBefore: number;
};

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

/**
 * Calendar date the staff screen shows for an instant. The screen filters on
 * the browser's local date, so this mirrors `appointmentDateKey`.
 */
function localDateKey(isoInstant: string): string {
	const date = new Date(isoInstant);
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Open JB-DR-001, select a size and open the fitting drawer. */
async function openBookingForm(
	page: Page,
	size: SeedSize,
): Promise<{ minDate: string }> {
	// Reservations go to the branch with the most stock for the variant, and
	// the staff half of this spec checks Main, so keep Main ahead.
	await ensureLeadBranchStock({
		sku: SKU_BY_SIZE[size],
		branchName: MAIN_BRANCH,
	});

	await page.goto(`/products/${STYLE_NUMBER}`);
	await expect(page.getByRole("heading", { name: PRODUCT_NAME })).toBeVisible();

	await page.getByRole("button", { name: size, exact: true }).click();

	await expect(page.getByText(/\d+ (left )?in stock\./).first()).toBeVisible();
	await page.getByRole("button", { name: "Reserve for fitting" }).click();

	const minDate = await page.getByLabel("Fitting date").getAttribute("min");
	expect(minDate, "the fitting date input has a minimum date").toBeTruthy();
	return { minDate: minDate ?? "" };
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

/** Book the first free slot 10-40 days out and capture the confirmation. */
async function bookFitting(page: Page, size: SeedSize): Promise<Booking> {
	const { minDate } = await openBookingForm(page, size);
	const dateInput = page.getByLabel("Fitting date");

	for (let offset = 10; offset <= 40; offset += 1) {
		const date = addDays(minDate, offset);
		// Sunday is closed by default (branch_settings.closed_weekdays).
		if (weekdayOf(date) === 0) {
			continue;
		}

		await dateInput.fill(date);
		await page.waitForTimeout(50);
		if ((await waitForAvailability(page)) !== "open") {
			continue;
		}

		const slotLabel = page
			.locator('label:has(input[name="fitting-slot"]:not([disabled]))')
			.first();
		const slotInstant = await slotLabel.locator("input").getAttribute("value");
		if (!slotInstant) {
			continue;
		}

		const labelText = (await slotLabel.innerText()).trim();
		const slotTime = labelText.split("\n")[0]?.trim() ?? "";
		const remainingBefore = Number(labelText.match(/(\d+)\s+left/)?.[1] ?? "0");

		await slotLabel.click();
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

		return {
			reference: reference ?? "",
			date,
			slotInstant,
			slotTime,
			remainingBefore,
		};
	}

	throw new Error("No bookable fitting slot found within the next 40 days");
}

/** Reserved column on the staff inventory screen for one SKU at Main. */
async function reservedOnInventoryScreen(
	page: Page,
	sku: string,
): Promise<number> {
	await page.goto("/staff/inventory");
	await expect(
		page.getByRole("heading", { name: "Branch inventory" }),
	).toBeVisible();
	await page.getByLabel("Branch").selectOption({ label: MAIN_BRANCH });

	const row = page.getByRole("row", { name: new RegExp(sku) });
	await expect(row).toBeVisible();
	const text = await row.getByTestId("inventory-reserved").innerText();
	const value = Number.parseInt(text, 10);
	expect(Number.isNaN(value), `reserved quantity for ${sku} is numeric`).toBe(
		false,
	);
	return value;
}

/** Find a reservation in the staff list and open its detail dialog. */
async function openStaffReservation(
	staffPage: Page,
	reference: string,
	appointmentDate: string,
): Promise<Locator> {
	await staffPage.goto("/staff/reservations");
	await expect(
		staffPage.getByRole("heading", { name: "Reservations", exact: true }),
	).toBeVisible();

	await staffPage.getByLabel("Branch").selectOption({ label: MAIN_BRANCH });
	await expect(staffPage.getByText(/\d+ loaded reservations/)).toBeVisible();
	await staffPage.getByLabel("Appointment date").fill(appointmentDate);

	const card = staffPage.getByRole("article", { name: reference });
	await expect(card).toBeVisible();
	await card
		.getByRole("button", { name: `View reservation ${reference}` })
		.click();

	const dialog = staffPage.getByRole("dialog", {
		name: `Reservation ${reference}`,
	});
	await expect(dialog).toBeVisible();
	return dialog;
}

/** READY then COMPLETED, each through its explicit confirmation step. */
async function markReadyAndComplete(dialog: Locator) {
	await dialog.getByRole("button", { name: "Mark ready", exact: true }).click();
	const readyConfirm = dialog.getByRole("group", { name: "Mark ready?" });
	await expect(readyConfirm).toBeVisible();
	await readyConfirm
		.getByRole("button", { name: "Mark ready", exact: true })
		.click();
	await expect(dialog.getByRole("status")).toContainText(
		"Reservation marked ready.",
	);
	await expect(dialog.getByText("Ready", { exact: true })).toBeVisible();

	await dialog
		.getByRole("button", { name: "Complete fitting", exact: true })
		.click();
	const completeConfirm = dialog.getByRole("group", {
		name: "Complete fitting?",
	});
	await expect(completeConfirm).toBeVisible();
	await completeConfirm
		.getByRole("button", { name: "Complete fitting", exact: true })
		.click();
	await expect(dialog.getByRole("status")).toContainText(
		"Reservation completed.",
	);
	await expect(dialog.getByText("Completed", { exact: true })).toBeVisible();
}

test("customer books, staff prepares and completes, and the hold is released", async ({
	page,
	browser,
}) => {
	const staffContext = await browser.newContext({
		storageState: STAFF_STATE,
		baseURL: WEB_ORIGIN,
	});
	const staffPage = await staffContext.newPage();

	try {
		const sku = SKU_BY_SIZE.S;
		const reservedBefore = await reservedOnInventoryScreen(staffPage, sku);

		const booking = await bookFitting(page, "S");

		// The customer sees the new reservation with its initial status.
		await page.goto("/account/reservations");
		const customerCard = page.getByRole("article", {
			name: booking.reference,
		});
		await expect(customerCard).toBeVisible();
		await expect(
			customerCard.getByText("Confirmed", { exact: true }),
		).toBeVisible();

		// The hold is visible on the staff inventory screen and in PostgreSQL.
		expect(await reservedOnInventoryScreen(staffPage, sku)).toBe(
			reservedBefore + 1,
		);
		expect(await reservedQuantity({ sku, branchName: MAIN_BRANCH })).toBe(
			reservedBefore + 1,
		);

		const dialog = await openStaffReservation(
			staffPage,
			booking.reference,
			localDateKey(booking.slotInstant),
		);
		await markReadyAndComplete(dialog);
		await dialog.getByRole("button", { name: "Close", exact: true }).click();
		await expect(dialog).toBeHidden();

		// Completing releases the hold exactly once (R-004).
		expect(await reservedOnInventoryScreen(staffPage, sku)).toBe(
			reservedBefore,
		);
		expect(await reservedQuantity({ sku, branchName: MAIN_BRANCH })).toBe(
			reservedBefore,
		);

		// The customer sees the terminal status on the account page.
		await page.goto("/account/reservations");
		await expect(
			page
				.getByRole("article", { name: booking.reference })
				.getByText("Completed", { exact: true }),
		).toBeVisible();
	} finally {
		await staffContext.close();
	}
});

test("customer cancels and both the stock hold and the slot are released", async ({
	page,
}) => {
	const sku = SKU_BY_SIZE.M;
	const reservedBefore = await reservedQuantity({
		sku,
		branchName: MAIN_BRANCH,
	});

	const booking = await bookFitting(page, "M");

	await page.goto("/account/reservations");
	const card = page.getByRole("article", { name: booking.reference });
	await expect(card).toBeVisible();
	await expect(card.getByText("Confirmed", { exact: true })).toBeVisible();
	expect(await reservedQuantity({ sku, branchName: MAIN_BRANCH })).toBe(
		reservedBefore + 1,
	);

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
	expect(await reservedQuantity({ sku, branchName: MAIN_BRANCH })).toBe(
		reservedBefore,
	);

	// The freed appointment capacity is visible again on the booking form.
	await openBookingForm(page, "M");
	await page.getByLabel("Fitting date").fill(booking.date);
	await page.waitForTimeout(50);
	expect(await waitForAvailability(page)).toBe("open");

	const slotLabels = page.locator('label:has(input[name="fitting-slot"])');
	const slotCount = await slotLabels.count();
	let remainingAfter: number | null = null;
	for (let index = 0; index < slotCount; index += 1) {
		const text = (await slotLabels.nth(index).innerText()).trim();
		if (text.startsWith(booking.slotTime)) {
			remainingAfter = Number(text.match(/(\d+)\s+left/)?.[1] ?? "0");
			break;
		}
	}
	expect(
		remainingAfter,
		`slot ${booking.slotTime} is listed again`,
	).not.toBeNull();
	expect(remainingAfter).toBe(booking.remainingBefore);
});
