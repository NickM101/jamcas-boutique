import { expect, test } from "@playwright/test";

test("home lists seeded products", async ({ page }) => {
	await page.goto("/");

	await expect(page.getByTestId("product-card").first()).toBeVisible();
	await expect(
		page.getByRole("link", { name: /Aurora Maxi Dress/ }),
	).toBeVisible();
	await expect(page.getByRole("link", { name: /Church Hat/ })).toBeVisible();
});

test("occasion filter narrows the listing and can be cleared", async ({
	page,
}) => {
	await page.goto("/");
	const cards = page.getByTestId("product-card");
	await expect(cards.first()).toBeVisible();
	const allProducts = await cards.count();

	await page.getByRole("button", { name: "Wedding" }).click();

	await expect(page).toHaveURL(/occasion=wedding/);
	// Seeded wedding pieces exist, and the filter still narrows the full list.
	await expect(cards.first()).toBeVisible();
	await expect(cards).not.toHaveCount(allProducts);

	await page.getByRole("button", { name: "All occasions" }).click();

	await expect(page).not.toHaveURL(/occasion=/);
	await expect(cards).toHaveCount(allProducts);
});

test("search finds a product by style number", async ({ page }) => {
	await page.goto("/");

	await page
		.getByRole("searchbox", { name: "Search the catalogue" })
		.fill("JB-AC-002");
	await page.getByRole("button", { name: "Search" }).click();

	await expect(page).toHaveURL(/search=JB-AC-002/);
	await expect(page.getByTestId("product-card")).toHaveCount(1);
	await expect(page.getByRole("link", { name: /Church Hat/ })).toBeVisible();
});

test("variant price follows the selected size", async ({ page }) => {
	await page.goto("/products/JB-TP-001");

	const price = page.getByTestId("product-price");
	await expect(price).toHaveText("KES 3,950");

	await page.getByRole("button", { name: "S", exact: true }).click();
	await expect(price).toHaveText("KES 3,800");
});

test("clicking a product opens the detail page with variants", async ({
	page,
}) => {
	await page.goto("/");

	await page.getByRole("link", { name: /Aurora Maxi Dress/ }).click();

	await expect(page).toHaveURL(/\/products\/aurora-maxi-dress$/);
	await expect(
		page.getByRole("heading", { name: "Aurora Maxi Dress" }),
	).toBeVisible();
	for (const size of ["S", "M", "L"]) {
		await expect(
			page.getByRole("button", { name: size, exact: true }),
		).toBeVisible();
	}
	await expect(page.getByRole("combobox", { name: "Branch" })).toBeVisible();
	await expect(page.getByText(/\d+ available at/)).toBeVisible();
});
