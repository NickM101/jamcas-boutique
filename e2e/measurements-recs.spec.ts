import {
	expect,
	type Locator,
	type Page,
	type Request,
	test,
} from "@playwright/test";

import {
	customerIdentity,
	customerProfileByEmail,
	eventCount,
	measurementRows,
	productIdByStyleNumber,
} from "./measurements-db";

/**
 * Measurements, consent and recommendations E2E against the real stack:
 * /account/measurements -> tRPC -> PostgreSQL -> the dashboard card.
 *
 * The dev database persists between runs, so measurement assertions compare
 * against a before snapshot. The consent test uses opt-out as a clean reset
 * because the API hard-deletes the customer's events at that point. The file
 * runs serially: every test shares one customer account and the consent test
 * mutates the events the recommendation test reads.
 */

test.use({ storageState: "e2e/.auth/customer.json" });
test.describe.configure({ mode: "serial" });

const PRODUCT_STYLE = "JB-DR-001";
const PRODUCT_NAME = "Aurora Maxi Dress";
const OCCASION_PATH = "/occasions/wedding";

const numberFormatter = new Intl.NumberFormat("en-KE", {
	maximumFractionDigits: 1,
});

/** Same medium date format as the measurements UI, in the boutique timezone. */
function todayInNairobi(): string {
	return new Intl.DateTimeFormat("en-KE", {
		dateStyle: "medium",
		timeZone: "Africa/Nairobi",
	}).format(new Date());
}

/** Same one-decimal display as `formatMeasurementValue`, but parameterised. */
function display(cm: number, unit: "cm" | "in"): string {
	const value = unit === "cm" ? cm : cm / 2.54;
	return `${numberFormatter.format(value)} ${unit}`;
}

async function openMeasurements(page: Page) {
	await page.goto("/account/measurements");
	await expect(
		page.getByRole("heading", { name: "My measurements" }),
	).toBeVisible();
}

function consentCheckbox(page: Page): Locator {
	return page.getByRole("checkbox", {
		name: /Use my browsing to personalise recommendations/,
	});
}

/** Consent persists between runs, so each test starts from a known state. */
async function ensureTrackingOn(page: Page) {
	await openMeasurements(page);
	const checkbox = consentCheckbox(page);
	await expect(checkbox).toBeVisible();
	if (!(await checkbox.isChecked())) {
		await checkbox.click();
	}
	await expect(checkbox).toBeChecked();
}

function historySection(page: Page): Locator {
	return page.locator('section[aria-labelledby="measurement-history-heading"]');
}

test("a customer can save, convert, edit and delete a measurement snapshot", async ({
	page,
}) => {
	const identity = customerIdentity();
	const profile = await customerProfileByEmail(identity.email);
	const before = await measurementRows(profile.id);

	await openMeasurements(page);
	const history = historySection(page);
	const form = page.getByRole("form", { name: "Add measurements" });

	await form.getByLabel("Bust").fill("92");
	await form.getByLabel("Waist").fill("70.5");
	await form.getByLabel("Hips").fill("100");
	await form.getByRole("button", { name: "Save measurements" }).click();

	await expect(page.getByText("Measurements saved.")).toBeVisible();
	await expect(history.getByRole("article")).toHaveCount(before.length + 1);

	const saved = history.getByRole("article").first();
	await expect(saved.getByRole("heading", { level: 3 })).toHaveText(
		todayInNairobi(),
	);

	// PostgreSQL: exactly one new row, with the values entered in centimetres.
	const afterCreate = await measurementRows(profile.id);
	const created = afterCreate.find(
		(row) => !before.some((previous) => previous.id === row.id),
	);
	expect(created, "one new measurement row was stored").toBeTruthy();
	expect(created).toMatchObject({
		bustCm: 92,
		waistCm: 70.5,
		hipsCm: 100,
	});

	// The unit toggle is display-only; the stored values stay in centimetres.
	await page.getByRole("button", { name: "Inches (in)" }).click();
	// 92 cm -> 36.2 in, 70.5 cm -> 27.8 in, 100 cm -> 39.4 in.
	await expect(saved.getByText("36.2 in")).toBeVisible();
	await expect(saved.getByText("27.8 in")).toBeVisible();
	await expect(saved.getByText("39.4 in")).toBeVisible();
	await expect(saved.getByText(display(92, "cm"))).toHaveCount(0);

	await page.getByRole("button", { name: "Centimetres (cm)" }).click();
	await expect(saved.getByText("92 cm")).toBeVisible();

	// Edit one value through the history editor.
	await saved.getByRole("button", { name: /^Edit measurements from/ }).click();
	const editForm = page.getByRole("form", { name: "Edit measurements" });
	await expect(editForm.getByLabel("Bust")).toHaveValue("92");
	await editForm.getByLabel("Waist").fill("72.5");
	await editForm.getByRole("button", { name: "Save changes" }).click();

	await expect(page.getByText("Measurements updated.")).toBeVisible();
	await expect(
		history.getByRole("article").first().getByText("72.5 cm"),
	).toBeVisible();

	const updated = (await measurementRows(profile.id)).find(
		(row) => row.id === created?.id,
	);
	expect(updated).toMatchObject({
		bustCm: 92,
		waistCm: 72.5,
		hipsCm: 100,
	});

	// Delete needs the explicit two-step confirmation.
	await history
		.getByRole("article")
		.first()
		.getByRole("button", { name: /^Delete measurements from/ })
		.click();
	await expect(
		page.getByRole("group", { name: /^Confirm deleting measurements from/ }),
	).toBeVisible();
	await page.getByRole("button", { name: "Confirm delete" }).click();

	await expect(history.getByRole("article")).toHaveCount(before.length);
	await expect(
		page.getByRole("group", { name: /^Confirm deleting measurements from/ }),
	).toHaveCount(0);

	const remaining = await measurementRows(profile.id);
	expect(remaining.some((row) => row.id === created?.id)).toBe(false);
});

test("opting out deletes events, stops recording, and opting in resumes", async ({
	page,
}) => {
	const identity = customerIdentity();
	const profile = await customerProfileByEmail(identity.email);
	const productId = await productIdByStyleNumber(PRODUCT_STYLE);

	await ensureTrackingOn(page);
	await expect
		.poll(
			async () =>
				(await customerProfileByEmail(identity.email)).engagementOptOut,
		)
		.toBe(false);

	const before = await eventCount({
		customerProfileId: profile.id,
		eventType: "PRODUCT_VIEW",
		productId,
	});
	await page.goto(`/products/${PRODUCT_STYLE}`);
	await expect(page.getByRole("heading", { name: PRODUCT_NAME })).toBeVisible();
	await expect
		.poll(() =>
			eventCount({
				customerProfileId: profile.id,
				eventType: "PRODUCT_VIEW",
				productId,
			}),
		)
		.toBe(before + 1);

	// Opt out through the confirmation; the API deletes the whole history.
	await openMeasurements(page);
	const checkbox = consentCheckbox(page);
	await expect(checkbox).toBeChecked();
	await checkbox.click();
	await expect(
		page.getByRole("group", { name: "Confirm turning off tracking" }),
	).toBeVisible();
	await page
		.getByRole("button", { name: "Turn off and delete history" })
		.click();

	await expect(checkbox).not.toBeChecked();
	await expect(
		page.getByText("Tracking is off. No browsing events are recorded."),
	).toBeVisible();
	await expect
		.poll(
			async () =>
				(await customerProfileByEmail(identity.email)).engagementOptOut,
		)
		.toBe(true);
	await expect
		.poll(() => eventCount({ customerProfileId: profile.id }))
		.toBe(0);

	// Browsing while opted out still calls the API, but nothing is stored.
	const recordRequests: string[] = [];
	const onRequest = (request: Request) => {
		if (request.url().includes("engagement.record")) {
			recordRequests.push(request.url());
		}
	};
	page.on("request", onRequest);
	try {
		await page.goto(`/products/${PRODUCT_STYLE}`);
		await expect(
			page.getByRole("heading", { name: PRODUCT_NAME }),
		).toBeVisible();
		await expect.poll(() => recordRequests.length).toBeGreaterThan(0);
	} finally {
		page.off("request", onRequest);
	}
	expect(await eventCount({ customerProfileId: profile.id })).toBe(0);

	// Opting back in starts a fresh history and records again.
	await openMeasurements(page);
	await consentCheckbox(page).click();
	await expect(consentCheckbox(page)).toBeChecked();
	await expect
		.poll(
			async () =>
				(await customerProfileByEmail(identity.email)).engagementOptOut,
		)
		.toBe(false);

	await page.goto(`/products/${PRODUCT_STYLE}`);
	await expect(page.getByRole("heading", { name: PRODUCT_NAME })).toBeVisible();
	await expect
		.poll(() =>
			eventCount({
				customerProfileId: profile.id,
				eventType: "PRODUCT_VIEW",
				productId,
			}),
		)
		.toBe(1);
});

test("the dashboard recommends in-stock products with reasons and working links", async ({
	page,
}) => {
	const identity = customerIdentity();
	const profile = await customerProfileByEmail(identity.email);
	const productId = await productIdByStyleNumber(PRODUCT_STYLE);

	await ensureTrackingOn(page);

	// A couple of browsing signals: one product view and one occasion view.
	const productViews = await eventCount({
		customerProfileId: profile.id,
		eventType: "PRODUCT_VIEW",
		productId,
	});
	await page.goto(`/products/${PRODUCT_STYLE}`);
	await expect(page.getByRole("heading", { name: PRODUCT_NAME })).toBeVisible();
	await expect
		.poll(() =>
			eventCount({
				customerProfileId: profile.id,
				eventType: "PRODUCT_VIEW",
				productId,
			}),
		)
		.toBe(productViews + 1);

	const occasionViews = await eventCount({
		customerProfileId: profile.id,
		eventType: "OCCASION_VIEW",
	});
	await page.goto(OCCASION_PATH);
	await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
	await expect
		.poll(() =>
			eventCount({
				customerProfileId: profile.id,
				eventType: "OCCASION_VIEW",
			}),
		)
		.toBe(occasionViews + 1);

	await page.goto("/dashboard");
	await expect(
		page.getByRole("heading", { name: /^Welcome back/ }),
	).toBeVisible();

	const card = page
		.locator('[data-slot="card"]')
		.filter({ has: page.getByText("Recommended for you", { exact: true }) });
	await expect(card).toBeVisible();
	await expect(card.getByRole("alert")).toHaveCount(0);

	const firstItem = card.locator("ul > li").first();
	await expect(firstItem).toBeVisible();

	const link = firstItem.getByRole("link");
	await expect(link).toHaveAttribute("href", /^\/products\//);
	// The fallback "Popular right now" is fine; the reason must never be empty.
	await expect(firstItem.locator("p")).toHaveText(/\S/);

	// The recommendation card's states do not break the rest of the dashboard.
	for (const title of ["Next fitting", "Your account", "Loyalty points"]) {
		await expect(page.getByText(title, { exact: true })).toBeVisible();
	}

	await link.click();
	await expect(page).toHaveURL(/\/products\/[a-z0-9-]+$/);
	await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});
