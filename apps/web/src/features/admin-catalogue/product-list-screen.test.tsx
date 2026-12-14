import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ProductListScreen } from "./product-list-screen";
import {
	errorQueryStub,
	mutationStub,
	pendingQueryStub,
	productFixture,
	queryStub,
} from "./test-fixtures";

const hooks = vi.hoisted(() => ({
	useAdminProducts: vi.fn(),
	useSetProductActive: vi.fn(),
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

let setActive: ReturnType<typeof mutationStub>;

beforeEach(() => {
	vi.clearAllMocks();
	setActive = mutationStub();
	hooks.useSetProductActive.mockReturnValue(setActive);
	hooks.useAdminProducts.mockReturnValue(
		queryStub({ items: [productFixture()], total: 1 }),
	);
});

describe("ProductListScreen", () => {
	it("shows a forbidden state when the API rejects the role", () => {
		hooks.useAdminProducts.mockReturnValue(
			errorQueryStub(
				Object.assign(new Error("You do not have permission"), {
					data: { code: "FORBIDDEN" },
				}),
			),
		);

		render(<ProductListScreen />);

		expect(
			screen.getByRole("heading", { name: "Not authorized" }),
		).toBeInTheDocument();
		expect(
			screen.queryByRole("link", { name: "New product" }),
		).not.toBeInTheDocument();
	});

	it("shows a loading state", () => {
		hooks.useAdminProducts.mockReturnValue(pendingQueryStub());

		render(<ProductListScreen />);

		expect(screen.getByRole("status")).toHaveAttribute("aria-busy", "true");
	});

	it("shows the API error and retries", async () => {
		const user = userEvent.setup();
		const error = Object.assign(new Error("Database unavailable"), {
			data: { code: "INTERNAL_SERVER_ERROR" },
		});
		const stub = errorQueryStub(error);
		hooks.useAdminProducts.mockReturnValue(stub);

		render(<ProductListScreen />);

		expect(
			screen.getByRole("heading", { name: "Could not load products" }),
		).toBeInTheDocument();
		expect(screen.getByText("Database unavailable")).toBeInTheDocument();
		await user.click(screen.getByRole("button", { name: "Try again" }));
		expect(stub.refetch).toHaveBeenCalledTimes(1);
	});

	it("shows an empty state when there are no products", () => {
		hooks.useAdminProducts.mockReturnValue(queryStub({ items: [], total: 0 }));

		render(<ProductListScreen />);

		expect(screen.getByText("No products yet.")).toBeInTheDocument();
	});

	it("renders products with price and status", () => {
		hooks.useAdminProducts.mockReturnValue(
			queryStub({
				items: [
					productFixture(),
					productFixture({
						id: "prod-2",
						name: "Lane Shirt",
						styleNumber: "JC-SH-002",
						active: false,
						basePriceMinor: 320_000,
					}),
				],
				total: 2,
			}),
		);

		render(<ProductListScreen />);

		expect(screen.getByText("Chuka Wrap Dress")).toBeInTheDocument();
		expect(screen.getByText(/KES 8,500/)).toBeInTheDocument();
		expect(screen.getByText("Lane Shirt")).toBeInTheDocument();
		expect(screen.getByText("Inactive")).toBeInTheDocument();
	});

	it("passes search and status filters to the query and resets paging", async () => {
		const user = userEvent.setup();
		hooks.useAdminProducts.mockReturnValue(
			queryStub({ items: [productFixture()], total: 40 }),
		);

		render(<ProductListScreen />);

		await user.click(screen.getByRole("button", { name: "Next" }));
		expect(hooks.useAdminProducts).toHaveBeenLastCalledWith(
			expect.objectContaining({ offset: 20, limit: 20 }),
		);

		await user.type(screen.getByLabelText("Search"), "wrap");
		expect(hooks.useAdminProducts).toHaveBeenLastCalledWith(
			expect.objectContaining({ search: "wrap", offset: 0 }),
		);

		await user.selectOptions(screen.getByLabelText("Status"), "inactive");
		expect(hooks.useAdminProducts).toHaveBeenLastCalledWith(
			expect.objectContaining({ active: false, offset: 0 }),
		);
	});

	it("asks for confirmation before deactivating and never deletes", async () => {
		const user = userEvent.setup();
		render(<ProductListScreen />);

		await user.click(screen.getByRole("button", { name: "Deactivate" }));
		const dialog = screen.getByRole("dialog", { name: "Deactivate product?" });
		expect(dialog).toBeInTheDocument();

		await user.click(
			within(dialog).getByRole("button", { name: "Deactivate" }),
		);
		expect(setActive.mutate).toHaveBeenCalledWith(
			{ productId: "prod-1", active: false },
			expect.objectContaining({ onSuccess: expect.any(Function) }),
		);
	});

	it("disables paging at the ends of the result set", () => {
		hooks.useAdminProducts.mockReturnValue(
			queryStub({ items: [productFixture()], total: 1 }),
		);

		render(<ProductListScreen />);

		expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
		expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
	});
});
