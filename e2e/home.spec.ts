import { expect, test } from "@playwright/test";

test("landing page responds and shows the main heading", async ({ page }) => {
	const response = await page.goto("/");

	expect(response?.status()).toBe(200);
	await expect(page.getByRole("heading", { name: "API Status" })).toBeVisible();
	await expect(page.getByRole("link", { name: "Home" })).toBeVisible();
});
