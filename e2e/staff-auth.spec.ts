import { expect, test } from "@playwright/test";

/**
 * Staff route access rules through the real stack.
 *
 * The staff project normally supplies the staff storageState; each describe
 * block overrides it for the case under test.
 */

test.describe("unauthenticated visitor", () => {
	test.use({ storageState: { cookies: [], origins: [] } });

	test("staff inventory redirects to login", async ({ page }) => {
		await page.goto("/staff/inventory");

		await expect(page).toHaveURL(/\/login(?:\?redirect=%2Fstaff)?$/);
		await expect(
			page.getByRole("heading", { name: "Create Account" }),
		).toBeVisible();
	});
});

test.describe("signed-in customer without a staff role", () => {
	test.use({ storageState: "e2e/.auth/customer.json" });

	test("staff inventory shows the not-authorized state", async ({ page }) => {
		await page.goto("/staff/inventory");

		// The route gate only requires a session; the API rejects the branch
		// inventory query and the screen explains why.
		await expect(
			page.getByRole("heading", { name: "Not authorized" }),
		).toBeVisible();
		await expect(
			page.getByText(/does not have a staff role for this branch/),
		).toBeVisible();
	});
});
