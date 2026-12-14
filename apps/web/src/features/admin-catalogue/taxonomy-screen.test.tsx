import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { TaxonomyScreen } from "./taxonomy-screen";
import {
	categoryFixture,
	errorQueryStub,
	mutationStub,
	occasionFixture,
	queryStub,
} from "./test-fixtures";

const hooks = vi.hoisted(() => ({
	useAdminCategories: vi.fn(),
	useAdminOccasions: vi.fn(),
	useCreateCategory: vi.fn(),
	useUpdateCategory: vi.fn(),
	useSetCategoryActive: vi.fn(),
	useCreateOccasion: vi.fn(),
	useUpdateOccasion: vi.fn(),
	useSetOccasionActive: vi.fn(),
}));

vi.mock("./use-admin-catalogue", () => hooks);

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

let createCategory: ReturnType<typeof mutationStub>;
let updateCategory: ReturnType<typeof mutationStub>;
let setCategoryActive: ReturnType<typeof mutationStub>;
let createOccasion: ReturnType<typeof mutationStub>;
let updateOccasion: ReturnType<typeof mutationStub>;
let setOccasionActive: ReturnType<typeof mutationStub>;

beforeEach(() => {
	vi.clearAllMocks();
	createCategory = mutationStub();
	updateCategory = mutationStub();
	setCategoryActive = mutationStub();
	createOccasion = mutationStub();
	updateOccasion = mutationStub();
	setOccasionActive = mutationStub();

	hooks.useAdminCategories.mockReturnValue(queryStub([categoryFixture]));
	hooks.useAdminOccasions.mockReturnValue(queryStub([occasionFixture]));
	hooks.useCreateCategory.mockReturnValue(createCategory);
	hooks.useUpdateCategory.mockReturnValue(updateCategory);
	hooks.useSetCategoryActive.mockReturnValue(setCategoryActive);
	hooks.useCreateOccasion.mockReturnValue(createOccasion);
	hooks.useUpdateOccasion.mockReturnValue(updateOccasion);
	hooks.useSetOccasionActive.mockReturnValue(setOccasionActive);
});

describe("TaxonomyScreen", () => {
	it("renders categories and flags inactive rows", () => {
		hooks.useAdminCategories.mockReturnValue(
			queryStub([
				categoryFixture,
				{
					...categoryFixture,
					id: "cat-2",
					name: "Archive",
					slug: "archive",
					active: false,
				},
			]),
		);

		render(<TaxonomyScreen />);

		expect(screen.getByText("Dresses")).toBeInTheDocument();
		expect(screen.getByText("Archive")).toBeInTheDocument();
		expect(screen.getByText("Inactive")).toBeInTheDocument();
	});

	it("creates a category from the dialog", async () => {
		const user = userEvent.setup();
		render(<TaxonomyScreen />);

		await user.click(screen.getByRole("button", { name: "New category" }));
		const dialog = screen.getByRole("dialog", { name: "New category" });
		await user.type(within(dialog).getByLabelText("Name"), "Shirts");
		await user.type(within(dialog).getByLabelText("Slug"), "shirts");
		await user.click(within(dialog).getByRole("button", { name: "Create" }));

		expect(createCategory.mutate).toHaveBeenCalledWith(
			{
				name: "Shirts",
				slug: "shirts",
				description: null,
				parentId: null,
			},
			expect.objectContaining({ onSuccess: expect.any(Function) }),
		);
	});

	it("validates the category slug before submitting", async () => {
		const user = userEvent.setup();
		render(<TaxonomyScreen />);

		await user.click(screen.getByRole("button", { name: "New category" }));
		const dialog = screen.getByRole("dialog", { name: "New category" });
		await user.type(within(dialog).getByLabelText("Name"), "Shirts");
		await user.type(within(dialog).getByLabelText("Slug"), "Not A Slug");
		await user.click(within(dialog).getByRole("button", { name: "Create" }));

		expect(
			screen.getByText(
				"Use lowercase letters, numbers and single dashes, e.g. dresses.",
			),
		).toBeInTheDocument();
		expect(createCategory.mutate).not.toHaveBeenCalled();
	});

	it("edits an existing category", async () => {
		const user = userEvent.setup();
		render(<TaxonomyScreen />);

		await user.click(
			screen.getByRole("button", { name: "Edit category Dresses" }),
		);
		const dialog = screen.getByRole("dialog", { name: "Edit category" });
		expect(within(dialog).getByLabelText("Name")).toHaveValue("Dresses");
		await user.clear(within(dialog).getByLabelText("Name"));
		await user.type(within(dialog).getByLabelText("Name"), "Dresses & gowns");
		await user.click(
			within(dialog).getByRole("button", { name: "Save category" }),
		);

		expect(updateCategory.mutate).toHaveBeenCalledWith(
			expect.objectContaining({
				categoryId: "cat-1",
				name: "Dresses & gowns",
				slug: "dresses",
			}),
			expect.objectContaining({ onSuccess: expect.any(Function) }),
		);
	});

	it("does not offer a category's descendants as its parent", async () => {
		hooks.useAdminCategories.mockReturnValue(
			queryStub([
				categoryFixture,
				{
					...categoryFixture,
					id: "cat-child",
					name: "Gowns",
					slug: "gowns",
					parentId: "cat-1",
				},
			]),
		);
		const user = userEvent.setup();
		render(<TaxonomyScreen />);

		await user.click(
			screen.getByRole("button", { name: "Edit category Dresses" }),
		);
		const dialog = screen.getByRole("dialog", { name: "Edit category" });

		expect(
			within(dialog).queryByRole("option", { name: "Gowns" }),
		).not.toBeInTheDocument();
	});

	it("confirms before deactivating a category", async () => {
		const user = userEvent.setup();
		render(<TaxonomyScreen />);

		await user.click(
			screen.getByRole("button", { name: "Deactivate category Dresses" }),
		);
		const dialog = screen.getByRole("dialog", {
			name: "Deactivate category?",
		});
		await user.click(
			within(dialog).getByRole("button", { name: "Deactivate" }),
		);

		expect(setCategoryActive.mutate).toHaveBeenCalledWith(
			{ categoryId: "cat-1", active: false },
			expect.objectContaining({ onSuccess: expect.any(Function) }),
		);
	});

	it("creates an occasion on the occasions tab", async () => {
		const user = userEvent.setup();
		render(<TaxonomyScreen />);

		await user.click(screen.getByRole("tab", { name: "Occasions" }));
		expect(screen.getByText("Weddings")).toBeInTheDocument();
		await user.click(screen.getByRole("button", { name: "New occasion" }));
		const dialog = screen.getByRole("dialog", { name: "New occasion" });
		await user.type(within(dialog).getByLabelText("Name"), "Workwear");
		await user.type(within(dialog).getByLabelText("Slug"), "workwear");
		await user.click(within(dialog).getByRole("button", { name: "Create" }));

		expect(createOccasion.mutate).toHaveBeenCalledWith(
			{ name: "Workwear", slug: "workwear", description: null },
			expect.objectContaining({ onSuccess: expect.any(Function) }),
		);
	});

	it("shows a forbidden state when the API rejects the role", () => {
		hooks.useAdminCategories.mockReturnValue(
			errorQueryStub(
				Object.assign(new Error("You do not have permission"), {
					data: { code: "FORBIDDEN" },
				}),
			),
		);

		render(<TaxonomyScreen />);

		expect(
			screen.getByRole("heading", { name: "Not authorized" }),
		).toBeInTheDocument();
	});

	it("shows an API conflict inline in the dialog", async () => {
		createCategory.error = Object.assign(
			new Error("Category slug already exists"),
			{
				data: { code: "CONFLICT" },
			},
		);
		const user = userEvent.setup();
		render(<TaxonomyScreen />);

		await user.click(screen.getByRole("button", { name: "New category" }));

		expect(
			screen.getByText("That slug is already in use."),
		).toBeInTheDocument();
		expect(screen.getByRole("alert")).toHaveTextContent(
			"Category slug already exists",
		);
	});
});
