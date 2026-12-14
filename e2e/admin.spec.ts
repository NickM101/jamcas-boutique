import { readFileSync } from "node:fs";

import { expect, test } from "@playwright/test";

import {
	LOYALTY_CUSTOMER_IDENTITY_FILE,
	type LoyaltyCustomerIdentity,
} from "./loyalty-db";
import { ensureAvailableStock } from "./sales-db";

/**
 * Administration E2E against the real stack: OWNER screens -> tRPC -> PostgreSQL.
 *
 * The dev database persists between runs, so every test creates uniquely named
 * records (style numbers, SKUs, category names and slugs carry a timestamp
 * suffix), deactivates instead of deleting, restores the branch setting it
 * changes and asserts counts/deltas rather than absolute totals. The file runs
 * serially because the tests share the branch settings and the audit trail.
 */

test.describe.configure({ mode: "serial" });

const MAIN_BRANCH = "Jamcas Boutique - Main Branch";
const POS_SKU = "JB-DR-001-L-EMR";
const POS_SEARCH_TERM = "JB-DR-001";

/** A 1x1 transparent PNG; the API validates magic bytes, not the filename. */
const TINY_PNG = Buffer.from(
	"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
	"base64",
);

let sequence = 0;

/** Short, unique, uppercase suffix for style numbers and SKUs. */
function uniqueSuffix(): string {
	sequence += 1;
	return `${Date.now().toString(36)}${sequence.toString(36)}`.toUpperCase();
}

function customerIdentity(): LoyaltyCustomerIdentity {
	return JSON.parse(
		readFileSync(LOYALTY_CUSTOMER_IDENTITY_FILE, "utf8"),
	) as LoyaltyCustomerIdentity;
}

/** `YYYY-MM-DD` as the date input expects, in the runner's local timezone. */
function todayInput(): string {
	const now = new Date();
	const month = `${now.getMonth() + 1}`.padStart(2, "0");
	const day = `${now.getDate()}`.padStart(2, "0");
	return `${now.getFullYear()}-${month}-${day}`;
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

test("OWNER creates a product with a variant and image, then deactivates it", async ({
	page,
}) => {
	const suffix = uniqueSuffix();
	const styleNumber = `E2E-${suffix}`;
	const productName = `E2E Emerald Wrap ${suffix}`;
	const sku = `E2E-${suffix}-M-EMR`;

	await page.goto("/staff/admin/catalogue/new");
	await expect(
		page.getByRole("heading", { name: "New product" }),
	).toBeVisible();

	await page.getByLabel("Style number").fill(styleNumber);
	await page.getByLabel("Name", { exact: true }).fill(productName);
	await page.getByLabel("Category").selectOption({ label: "Dresses" });
	await page.getByLabel("Base price (KES)").fill("2500");
	await page.getByRole("button", { name: "Create product" }).click();

	// The form redirects to the new product's edit page.
	await expect(
		page.getByRole("heading", { name: "Edit product" }),
	).toBeVisible();
	await expect(page.getByLabel("Style number")).toHaveValue(styleNumber);

	// One variant: unique SKU, size and colour.
	await page.getByRole("button", { name: "Add variant" }).click();
	const variantDialog = page.getByRole("dialog", { name: "Add variant" });
	await variantDialog.getByLabel("SKU").fill(sku);
	await variantDialog.getByLabel("Size").fill("M");
	await variantDialog.getByLabel("Colour").fill("Emerald");
	await variantDialog.getByRole("button", { name: "Add variant" }).click();
	await expect(variantDialog).toBeHidden();

	const variants = page.getByRole("list", { name: "Product variants" });
	await expect(variants.getByText(sku)).toBeVisible();
	await expect(variants.getByText("Active")).toBeVisible();

	// Upload two in-memory PNGs, then promote the second to primary.
	const imagesSection = page.getByRole("region", { name: "Images" });
	const imageList = imagesSection.getByRole("list", { name: "Product images" });

	await imagesSection.getByLabel("Image file").setInputFiles({
		name: "e2e-emerald-1.png",
		mimeType: "image/png",
		buffer: TINY_PNG,
	});
	await imagesSection
		.getByLabel("Alt text (optional)")
		.fill("E2E emerald front");
	await imagesSection.getByRole("button", { name: "Upload image" }).click();
	await expect(imageList.getByRole("listitem")).toHaveCount(1);
	await expect(
		imageList.getByRole("listitem").first().getByText("Primary", {
			exact: true,
		}),
	).toBeVisible();

	await imagesSection.getByLabel("Image file").setInputFiles({
		name: "e2e-emerald-2.png",
		mimeType: "image/png",
		buffer: TINY_PNG,
	});
	await imagesSection.getByRole("button", { name: "Upload image" }).click();
	await expect(imageList.getByRole("listitem")).toHaveCount(2);

	await imagesSection
		.getByRole("button", { name: "Set image 2 as primary" })
		.click();
	await expect(
		imagesSection.getByRole("button", { name: "Set image 2 as primary" }),
	).toBeDisabled();
	await expect(
		imageList
			.getByRole("listitem")
			.nth(1)
			.getByText("Primary", { exact: true }),
	).toBeVisible();

	// Admin list: search finds the new active product.
	await page.goto("/staff/admin/catalogue");
	await page.getByLabel("Search").fill(styleNumber);
	const products = page.getByRole("list", { name: "Products" });
	const productRow = products
		.getByRole("listitem")
		.filter({ hasText: styleNumber });
	await expect(productRow).toHaveCount(1);
	await expect(productRow.getByText(productName)).toBeVisible();
	await expect(productRow.getByText("Active")).toBeVisible();
	await expect(productRow.getByText("KES 2,500")).toBeVisible();

	// Storefront: the active product page renders.
	await page.goto(`/products/${styleNumber}`);
	await expect(page.getByRole("heading", { name: productName })).toBeVisible();
	await expect(page.getByTestId("product-price")).toHaveText("KES 2,500");

	// Deactivate from the admin list.
	await page.goto("/staff/admin/catalogue");
	await page.getByLabel("Search").fill(styleNumber);
	const rowToDeactivate = page
		.getByRole("list", { name: "Products" })
		.getByRole("listitem")
		.filter({ hasText: styleNumber });
	await rowToDeactivate.getByRole("button", { name: "Deactivate" }).click();
	const confirmDeactivate = page.getByRole("dialog", {
		name: "Deactivate product?",
	});
	await confirmDeactivate.getByRole("button", { name: "Deactivate" }).click();
	await expect(confirmDeactivate).toBeHidden();

	// Still visible in admin, now inactive.
	await page.getByLabel("Status").selectOption("inactive");
	const inactiveRow = page
		.getByRole("list", { name: "Products" })
		.getByRole("listitem")
		.filter({ hasText: styleNumber });
	await expect(inactiveRow).toHaveCount(1);
	await expect(inactiveRow.getByText("Inactive")).toBeVisible();

	// Gone from the storefront.
	await page.goto(`/products/${styleNumber}`);
	await expect(
		page.getByRole("heading", { name: /find that piece/ }),
	).toBeVisible();
});

test("OWNER creates, edits and deactivates a category", async ({ page }) => {
	const suffix = uniqueSuffix();
	const name = `E2E Category ${suffix}`;
	const slug = `e2e-category-${suffix.toLowerCase()}`;
	const editedName = `${name} Edited`;

	await page.goto("/staff/admin/taxonomy");
	await page.getByRole("button", { name: "New category" }).click();
	const createDialog = page.getByRole("dialog", { name: "New category" });
	await createDialog.getByLabel("Name").fill(name);
	await createDialog.getByLabel("Slug").fill(slug);
	await createDialog.getByRole("button", { name: "Create" }).click();
	await expect(createDialog).toBeHidden();

	const categories = page.getByRole("list", { name: "Categories" });
	await expect(
		categories.getByRole("listitem").filter({ hasText: name }),
	).toHaveCount(1);

	await page.getByRole("button", { name: `Edit category ${name}` }).click();
	const editDialog = page.getByRole("dialog", { name: "Edit category" });
	await editDialog.getByLabel("Name").fill(editedName);
	await editDialog.getByRole("button", { name: "Save category" }).click();
	await expect(editDialog).toBeHidden();

	const editedRow = categories
		.getByRole("listitem")
		.filter({ hasText: editedName });
	await expect(editedRow).toHaveCount(1);

	await page
		.getByRole("button", { name: `Deactivate category ${editedName}` })
		.click();
	const confirmDeactivate = page.getByRole("dialog", {
		name: "Deactivate category?",
	});
	await confirmDeactivate.getByRole("button", { name: "Deactivate" }).click();
	await expect(confirmDeactivate).toBeHidden();

	await expect(editedRow.getByText("Inactive")).toBeVisible();
});

test("OWNER changes a branch setting, sees it persist and finds it in the audit log", async ({
	page,
}) => {
	await page.goto("/staff/admin/branches");
	const branch = page.getByRole("listitem", { name: MAIN_BRANCH });
	const discount = branch.getByLabel("Max discount (%)");
	await expect(discount).toBeVisible();

	const original = Number(await discount.inputValue());
	const next = original >= 100 ? original - 1 : original + 1;

	await discount.fill(String(next));
	await branch.getByRole("button", { name: "Save settings" }).click();
	await expect(branch.getByRole("status")).toHaveText("Branch settings saved.");

	// Reload proves the value came back from the API, not just local state.
	await page.reload();
	const reloadedBranch = page.getByRole("listitem", { name: MAIN_BRANCH });
	await expect(reloadedBranch.getByLabel("Max discount (%)")).toHaveValue(
		String(next),
	);

	// The audit trail records the change in the same transaction.
	await page.goto("/staff/admin/audit");
	await page.getByLabel("Entity type").fill("branch_settings");
	await page.getByRole("button", { name: "Filter" }).click();
	const auditTable = page.getByRole("table", { name: "Audit entries" });
	await expect(auditTable).toBeVisible();

	const newestEntry = auditTable.getByRole("row").nth(1);
	await expect(newestEntry).toContainText("branchSettings.update");
	await expect(newestEntry).toContainText("branch_settings");
	await newestEntry.getByRole("button", { name: "Show details" }).click();

	const details = JSON.parse(await newestEntry.locator("pre").innerText()) as {
		before: { maxDiscountPercent: number };
		after: { maxDiscountPercent: number };
	};
	expect(details.before.maxDiscountPercent).toBe(original);
	expect(details.after.maxDiscountPercent).toBe(next);

	// Restore the setting for the next spec and run.
	await page.goto("/staff/admin/branches");
	const restoreBranch = page.getByRole("listitem", { name: MAIN_BRANCH });
	await restoreBranch.getByLabel("Max discount (%)").fill(String(original));
	await restoreBranch.getByRole("button", { name: "Save settings" }).click();
	await expect(restoreBranch.getByRole("status")).toHaveText(
		"Branch settings saved.",
	);
});

test("OWNER assigns and removes a branch-scoped MANAGER role for the customer user", async ({
	page,
}) => {
	const identity = customerIdentity();

	await page.goto("/staff/admin/users");
	await page.getByLabel("Search users").fill(identity.email);
	await page.getByRole("button", { name: "Search" }).click();

	// The unique email identifies this run's customer user; the auth user's
	// display name ("E2E customer") is reused by every run.
	const userCard = page
		.getByRole("listitem")
		.filter({ hasText: identity.email });
	await expect(userCard).toBeVisible();
	await expect(userCard).toContainText(identity.email);

	await userCard.getByRole("button", { name: "Assign role" }).click();
	const assignDialog = page.getByRole("dialog", {
		name: /^Assign role to /,
	});
	await assignDialog
		.getByLabel("Role", { exact: true })
		.selectOption("MANAGER");
	await assignDialog
		.getByLabel("Branch", { exact: true })
		.selectOption({ label: MAIN_BRANCH });
	await assignDialog.getByRole("button", { name: "Assign role" }).click();
	await expect(assignDialog).toBeHidden();

	const managerBadge = `MANAGER · ${MAIN_BRANCH}`;
	await expect(userCard).toContainText(managerBadge);

	await userCard
		.getByRole("button", { name: /^Remove MANAGER role from / })
		.click();
	await expect(userCard).not.toContainText(managerBadge);
	await expect(userCard.getByText("No staff role.")).toBeVisible();
});

test("Reports show today's POS sale in the summary and top products", async ({
	page,
}) => {
	await ensureAvailableStock({
		sku: POS_SKU,
		branchName: MAIN_BRANCH,
		minimum: 6,
	});

	// Complete a cash sale first so the report has something to aggregate.
	await page.goto("/staff/sales");
	await expect(
		page.getByRole("heading", { name: "Point of sale" }),
	).toBeVisible();
	await page.getByLabel("Branch").selectOption({ label: MAIN_BRANCH });
	await page.getByLabel("Search catalogue").fill(POS_SEARCH_TERM);
	const addToSale = page.getByRole("button", {
		name: `Add ${POS_SKU} to sale`,
	});
	await expect(addToSale).toBeEnabled();
	await addToSale.click();
	await expect(page.getByTestId(`line-total-${POS_SKU}`)).toBeVisible();

	const saleTotal = parseKes(await page.getByTestId("cart-total").innerText());
	expect(saleTotal).toBeGreaterThan(0);

	await page.getByRole("button", { name: "Exact amount" }).click();
	await expect(page.getByTestId("payments-balance")).toHaveText("KES 0");
	await page.getByRole("button", { name: /^Complete sale/ }).click();
	const receipt = page.getByRole("region", { name: /Receipt SALE-/ });
	await expect(receipt).toBeVisible();
	await expect(receipt.getByText("Completed", { exact: true })).toBeVisible();

	// Reports for today's range render the sale without an error state.
	await page.goto("/staff/admin/reports");
	const today = todayInput();
	await page.getByLabel("From", { exact: true }).fill(today);
	await page.getByLabel("To", { exact: true }).fill(today);

	const summary = page.getByRole("region", { name: "Sales summary" });
	await expect(summary.locator("dl")).toBeVisible();
	const stats = summary.locator("dl > div");
	const saleCount = Number(
		await stats.filter({ hasText: "Sales" }).locator("dd").innerText(),
	);
	expect(saleCount).toBeGreaterThan(0);
	const gross = await stats
		.filter({ hasText: "Gross" })
		.locator("dd")
		.innerText();
	expect(parseKes(gross)).toBeGreaterThan(0);
	await expect(page.getByText("Could not load the sales summary")).toHaveCount(
		0,
	);

	const topProducts = page.getByRole("region", { name: "Top products" });
	await expect(topProducts.locator("tbody tr").first()).toBeVisible();
	await expect(topProducts.getByRole("table")).toContainText(POS_SKU);
	await expect(page.getByText("Could not load top products")).toHaveCount(0);
});
