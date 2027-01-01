import { expect, test } from "@playwright/test";

test("landing page responds and shows the storefront", async ({ page }) => {
	const response = await page.goto("/");

	expect(response?.status()).toBe(200);
	await expect(
		page.getByRole("heading", { name: "Dressed for December" }),
	).toBeVisible();
	await expect(page.getByRole("link", { name: "Shop" }).first()).toBeVisible();
});

test("visit us section shows the shop address and hours", async ({ page }) => {
	await page.goto("/");

	const visit = page.locator("#visit-us");
	await expect(
		visit.getByRole("heading", { name: "Come see it in person" }),
	).toBeVisible();
	await expect(
		visit.getByText("Opposite Co-op Bank, Chuka Branch"),
	).toBeVisible();
	await expect(
		visit.getByText("Monday to Saturday, 9:30am to 7pm"),
	).toBeVisible();
	await expect(visit.getByText("Closed on Sundays")).toBeVisible();
});
