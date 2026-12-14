import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ProductFormScreen } from "./product-form-screen";
import {
	categoryFixture,
	errorQueryStub,
	mutationStub,
	occasionFixture,
	productDetailFixture,
	queryStub,
} from "./test-fixtures";

const hooks = vi.hoisted(() => ({
	useAdminProduct: vi.fn(),
	useAdminCategories: vi.fn(),
	useAdminOccasions: vi.fn(),
	useCreateProduct: vi.fn(),
	useUpdateProduct: vi.fn(),
	useSetProductActive: vi.fn(),
	useCreateVariant: vi.fn(),
	useUpdateVariant: vi.fn(),
	useSetVariantActive: vi.fn(),
	useSetVariantTrackingMode: vi.fn(),
	useVariantUnits: vi.fn(),
	useReceiveUnits: vi.fn(),
	useDamageUnit: vi.fn(),
	useCatalogueBranches: vi.fn(),
	useCatalogueAccount: vi.fn(),
	useUploadProductImage: vi.fn(),
	useReorderProductImages: vi.fn(),
	useRemoveProductImage: vi.fn(),
	useSetPrimaryProductImage: vi.fn(),
}));

vi.mock("./use-admin-catalogue", () => hooks);

const push = vi.fn();

vi.mock("next/navigation", () => ({
	useRouter: () => ({ push }),
}));

vi.mock("next/link", () => ({
	default: ({
		href,
		children,
		...props
	}: { href: unknown; children: ReactNode } & Record<string, unknown>) => (
		<a href={typeof href === "string" ? href : "#"} {...props}>
			{children}
		</a>
	),
}));

let createProduct: ReturnType<typeof mutationStub>;
let updateProduct: ReturnType<typeof mutationStub>;
let setProductActive: ReturnType<typeof mutationStub>;

beforeEach(() => {
	vi.clearAllMocks();
	createProduct = mutationStub();
	updateProduct = mutationStub();
	setProductActive = mutationStub();

	hooks.useAdminProduct.mockReturnValue(queryStub(undefined));
	hooks.useAdminCategories.mockReturnValue(queryStub([categoryFixture]));
	hooks.useAdminOccasions.mockReturnValue(queryStub([occasionFixture]));
	hooks.useCreateProduct.mockReturnValue(createProduct);
	hooks.useUpdateProduct.mockReturnValue(updateProduct);
	hooks.useSetProductActive.mockReturnValue(setProductActive);
	hooks.useCreateVariant.mockReturnValue(mutationStub());
	hooks.useUpdateVariant.mockReturnValue(mutationStub());
	hooks.useSetVariantActive.mockReturnValue(mutationStub());
	hooks.useSetVariantTrackingMode.mockReturnValue(mutationStub());
	hooks.useVariantUnits.mockReturnValue(queryStub({ items: [], total: 0 }));
	hooks.useReceiveUnits.mockReturnValue(mutationStub());
	hooks.useDamageUnit.mockReturnValue(mutationStub());
	hooks.useCatalogueBranches.mockReturnValue(
		queryStub([{ id: "b1", name: "Chuka Main" }]),
	);
	hooks.useCatalogueAccount.mockReturnValue(queryStub({ roles: [] }));
	hooks.useUploadProductImage.mockReturnValue(mutationStub());
	hooks.useReorderProductImages.mockReturnValue(mutationStub());
	hooks.useRemoveProductImage.mockReturnValue(mutationStub());
	hooks.useSetPrimaryProductImage.mockReturnValue(mutationStub());
});

async function fillRequiredCreateFields(
	user: ReturnType<typeof userEvent.setup>,
	price = "8500",
) {
	await user.type(screen.getByLabelText("Style number"), "JC-DR-001");
	await user.type(screen.getByLabelText("Name"), "Chuka Wrap Dress");
	await user.selectOptions(screen.getByLabelText("Category"), "cat-1");
	await user.type(screen.getByLabelText("Base price (KES)"), price);
}

describe("ProductFormScreen", () => {
	it("blocks an empty create form with field errors", async () => {
		const user = userEvent.setup();
		render(<ProductFormScreen />);

		await user.click(screen.getByRole("button", { name: "Create product" }));

		expect(screen.getByText("Enter the style number.")).toBeInTheDocument();
		expect(screen.getByText("Enter the product name.")).toBeInTheDocument();
		expect(screen.getByText("Choose a category.")).toBeInTheDocument();
		expect(screen.getByText("Enter a price in KES.")).toBeInTheDocument();
		expect(createProduct.mutate).not.toHaveBeenCalled();
	});

	it("converts a KES price with separators and cents to integer minor units", async () => {
		const user = userEvent.setup();
		render(<ProductFormScreen />);

		await fillRequiredCreateFields(user, "8,500.50");
		await user.click(screen.getByRole("checkbox", { name: "Weddings" }));
		await user.click(screen.getByRole("button", { name: "Create product" }));

		expect(createProduct.mutate).toHaveBeenCalledWith(
			{
				styleNumber: "JC-DR-001",
				name: "Chuka Wrap Dress",
				description: null,
				categoryId: "cat-1",
				basePriceMinor: 850_050,
				occasionIds: ["occ-1"],
				active: true,
			},
			expect.objectContaining({ onSuccess: expect.any(Function) }),
		);
	});

	it("rejects a price that cannot be represented exactly", async () => {
		const user = userEvent.setup();
		render(<ProductFormScreen />);

		await fillRequiredCreateFields(user, "12.345");
		await user.click(screen.getByRole("button", { name: "Create product" }));

		expect(
			screen.getByText("Enter a valid KES amount, e.g. 8,500 or 8500.50."),
		).toBeInTheDocument();
		expect(createProduct.mutate).not.toHaveBeenCalled();
	});

	it("rejects a malformed slug before submitting", async () => {
		const user = userEvent.setup();
		render(<ProductFormScreen />);

		await fillRequiredCreateFields(user);
		await user.type(screen.getByLabelText("Slug (optional)"), "Aurora Dress!");
		await user.click(screen.getByRole("button", { name: "Create product" }));

		expect(
			screen.getByText("Use lowercase letters, numbers and single hyphens."),
		).toBeInTheDocument();
		expect(createProduct.mutate).not.toHaveBeenCalled();
	});

	it("sends an edited slug when saving", async () => {
		hooks.useAdminProduct.mockReturnValue(queryStub(productDetailFixture()));
		const user = userEvent.setup();
		render(<ProductFormScreen productId="prod-1" />);

		const slugInput = screen.getByLabelText("Slug (optional)");
		expect(slugInput).toHaveValue("chuka-wrap-dress");
		await user.clear(slugInput);
		await user.type(slugInput, "chuka-wrap-dress-ii");
		await user.click(screen.getByRole("button", { name: "Save product" }));

		expect(updateProduct.mutate).toHaveBeenCalledWith(
			expect.objectContaining({ slug: "chuka-wrap-dress-ii" }),
			expect.objectContaining({ onSuccess: expect.any(Function) }),
		);
	});

	it("surfaces a duplicate-slug conflict from the API", () => {
		hooks.useAdminProduct.mockReturnValue(queryStub(productDetailFixture()));
		updateProduct.error = Object.assign(
			new Error("That slug is already in use. Choose another."),
			{ data: { code: "CONFLICT" } },
		);
		render(<ProductFormScreen productId="prod-1" />);

		expect(
			screen.getByText("That slug is already in use. Choose another."),
		).toBeInTheDocument();
	});

	it("navigates to the edit page after creating a product", async () => {
		const user = userEvent.setup();
		createProduct.mutate.mockImplementation(
			(_input: unknown, options?: { onSuccess?: (product: unknown) => void }) =>
				options?.onSuccess?.({ id: "prod-9" }),
		);
		render(<ProductFormScreen />);

		await fillRequiredCreateFields(user);
		await user.click(screen.getByRole("button", { name: "Create product" }));

		expect(push).toHaveBeenCalledWith("/staff/admin/catalogue/prod-9");
	});

	it("prefills an existing product and saves it in minor units", async () => {
		hooks.useAdminProduct.mockReturnValue(queryStub(productDetailFixture()));
		const user = userEvent.setup();
		render(<ProductFormScreen productId="prod-1" />);

		expect(screen.getByLabelText("Style number")).toHaveValue("JC-DR-001");
		expect(screen.getByLabelText("Base price (KES)")).toHaveValue("8500");

		await user.clear(screen.getByLabelText("Name"));
		await user.type(screen.getByLabelText("Name"), "Chuka Wrap Dress II");
		await user.click(screen.getByRole("button", { name: "Save product" }));

		expect(updateProduct.mutate).toHaveBeenCalledWith(
			expect.objectContaining({
				productId: "prod-1",
				name: "Chuka Wrap Dress II",
				basePriceMinor: 850_000,
				occasionIds: ["occ-1"],
			}),
			expect.objectContaining({ onSuccess: expect.any(Function) }),
		);
	});

	it("applies an active-flag change through setActive after saving", async () => {
		hooks.useAdminProduct.mockReturnValue(queryStub(productDetailFixture()));
		updateProduct.mutate.mockImplementation(
			(_input: unknown, options?: { onSuccess?: () => void }) =>
				options?.onSuccess?.(),
		);
		const user = userEvent.setup();
		render(<ProductFormScreen productId="prod-1" />);

		await user.click(
			screen.getByRole("checkbox", { name: "Active (visible in the shop)" }),
		);
		await user.click(screen.getByRole("button", { name: "Save product" }));

		expect(setProductActive.mutate).toHaveBeenCalledWith(
			{ productId: "prod-1", active: false },
			expect.objectContaining({ onSuccess: expect.any(Function) }),
		);
	});

	it("shows a forbidden state when the API rejects the role", () => {
		hooks.useAdminProduct.mockReturnValue(
			errorQueryStub(
				Object.assign(new Error("You do not have permission"), {
					data: { code: "FORBIDDEN" },
				}),
			),
		);

		render(<ProductFormScreen productId="prod-1" />);

		expect(
			screen.getByRole("heading", { name: "Not authorized" }),
		).toBeInTheDocument();
	});
});
