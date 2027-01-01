import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AccountOrders } from "./account-orders";

const { useMySales } = vi.hoisted(() => ({ useMySales: vi.fn() }));

vi.mock("./use-checkout", () => ({ useMySales }));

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

const paidSale = {
	id: "s1",
	reference: "SALE-20261214-ABCD1234",
	status: "PAID",
	channel: "ONLINE",
	createdAt: "2026-12-14T06:00:00.000Z",
	completedAt: null,
	expiresAt: null,
	totalMinor: 1_700_000,
	balanceDueMinor: 0,
	branch: { id: "b1", name: "Chuka Main" },
	items: [
		{
			id: "i1",
			quantity: 2,
			productNameSnapshot: "Emerald Wrap Dress",
			sizeSnapshot: "M",
			colourSnapshot: "Emerald",
			skuSnapshot: "SKU-1",
			lineTotalMinor: 1_700_000,
		},
	],
};

const pendingSale = {
	...paidSale,
	id: "s2",
	reference: "SALE-20261213-EFGH5678",
	status: "PENDING_PAYMENT",
	createdAt: "2026-12-13T06:00:00.000Z",
	expiresAt: "2026-12-16T06:00:00.000Z",
	totalMinor: 450_050,
	balanceDueMinor: 450_050,
	items: [
		{
			id: "i2",
			quantity: 1,
			productNameSnapshot: "Ivory Silk Blouse",
			sizeSnapshot: "S",
			colourSnapshot: "Ivory",
			skuSnapshot: "SKU-2",
			lineTotalMinor: 450_050,
		},
	],
};

const completedSale = {
	...paidSale,
	id: "s3",
	reference: "SALE-20261102-IJKL9012",
	status: "COMPLETED",
	channel: "POS",
	createdAt: "2026-11-02T06:00:00.000Z",
	completedAt: "2026-11-03T06:00:00.000Z",
	totalMinor: 900_000,
	items: [
		{
			id: "i3",
			quantity: 1,
			productNameSnapshot: "Ankara Pleated Skirt",
			sizeSnapshot: null,
			colourSnapshot: "Gold",
			skuSnapshot: "SKU-3",
			lineTotalMinor: 900_000,
		},
	],
};

function mockSales(data: unknown[]) {
	useMySales.mockReturnValue({ isPending: false, isError: false, data });
}

describe("AccountOrders", () => {
	beforeEach(() => {
		useMySales.mockReset();
	});

	it("shows a loading state", () => {
		useMySales.mockReturnValue({ isPending: true });

		render(<AccountOrders />);

		expect(screen.getByRole("status")).toHaveAttribute("aria-busy", "true");
	});

	it("shows an error state with a retry", async () => {
		const user = userEvent.setup();
		const refetch = vi.fn();
		useMySales.mockReturnValue({
			isPending: false,
			isError: true,
			error: new Error("Database unavailable"),
			refetch,
		});

		render(<AccountOrders />);

		expect(
			screen.getByRole("heading", { name: "Could not load your purchases" }),
		).toBeInTheDocument();
		expect(screen.getByText("Database unavailable")).toBeInTheDocument();

		await user.click(screen.getByRole("button", { name: "Try again" }));
		expect(refetch).toHaveBeenCalledTimes(1);
	});

	it("shows the empty state when there are no purchases", () => {
		mockSales([]);

		render(<AccountOrders />);

		expect(screen.getByText("No purchases yet")).toBeInTheDocument();
	});

	it("lists purchases with status, items, next step and a labelled detail link", () => {
		mockSales([paidSale, pendingSale]);

		render(<AccountOrders />);

		expect(screen.getByText("SALE-20261214-ABCD1234")).toBeInTheDocument();
		expect(screen.getByText("SALE-20261213-EFGH5678")).toBeInTheDocument();
		expect(screen.getByText("Paid")).toBeInTheDocument();
		// The filter chip, the status badge and the review heading carry it.
		expect(screen.getAllByText("Awaiting payment").length).toBe(3);
		expect(screen.getByText(/17,000/)).toBeInTheDocument();
		expect(screen.getByText("Emerald Wrap Dress")).toBeInTheDocument();
		expect(screen.getByText("Ivory Silk Blouse")).toBeInTheDocument();
		expect(screen.getAllByText(/Chuka Main · Online/).length).toBe(2);
		expect(
			screen.getByRole("link", {
				name: "View order for order SALE-20261214-ABCD1234",
			}),
		).toHaveAttribute("href", "/checkout/SALE-20261214-ABCD1234");
	});

	it("gives pending purchases a complete-payment action with hold and balance facts", () => {
		mockSales([pendingSale]);

		render(<AccountOrders />);

		expect(screen.getByText(/Held until/)).toBeInTheDocument();
		expect(screen.getByText(/Balance due KES 4,500\.50/)).toBeInTheDocument();
		expect(
			screen.getByRole("link", {
				name: "Complete payment for order SALE-20261213-EFGH5678",
			}),
		).toHaveAttribute("href", "/checkout/SALE-20261213-EFGH5678");
	});

	it("tells paid purchases where to collect", () => {
		mockSales([paidSale]);

		render(<AccountOrders />);

		expect(screen.getByText(/Ready to collect/)).toBeInTheDocument();
		expect(screen.getByText(/collect at Chuka Main/)).toBeInTheDocument();
	});

	it("flags awaiting-payment purchases in the review card and filters to them on demand", async () => {
		const user = userEvent.setup();
		mockSales([paidSale, pendingSale]);

		render(<AccountOrders />);

		expect(
			screen.getByRole("heading", { name: "Find a purchase" }),
		).toBeInTheDocument();
		expect(
			screen.getByText(/complete payment before your hold expires/),
		).toBeInTheDocument();

		await user.click(
			screen.getByRole("button", { name: "Review awaiting payment" }),
		);

		expect(screen.getByText("SALE-20261213-EFGH5678")).toBeInTheDocument();
		expect(
			screen.queryByText("SALE-20261214-ABCD1234"),
		).not.toBeInTheDocument();
	});

	it("filters by status chip", async () => {
		const user = userEvent.setup();
		mockSales([paidSale, pendingSale, completedSale]);

		render(<AccountOrders />);

		await user.click(screen.getByRole("button", { name: "To collect" }));

		expect(screen.getByText("SALE-20261214-ABCD1234")).toBeInTheDocument();
		expect(
			screen.queryByText("SALE-20261213-EFGH5678"),
		).not.toBeInTheDocument();
		expect(
			screen.queryByText("SALE-20261102-IJKL9012"),
		).not.toBeInTheDocument();
		expect(screen.getByText(/Showing 1 of 3 purchases/)).toBeInTheDocument();
	});

	it("searches by piece name and reference, and clears back to all", async () => {
		const user = userEvent.setup();
		mockSales([paidSale, pendingSale]);

		render(<AccountOrders />);
		const search = screen.getByRole("searchbox", {
			name: "Search your purchases",
		});

		await user.type(search, "blouse");
		expect(screen.getByText("SALE-20261213-EFGH5678")).toBeInTheDocument();
		expect(
			screen.queryByText("SALE-20261214-ABCD1234"),
		).not.toBeInTheDocument();

		await user.click(screen.getByRole("button", { name: "Clear search" }));
		expect(screen.getByText("SALE-20261214-ABCD1234")).toBeInTheDocument();
		expect(screen.getByText("SALE-20261213-EFGH5678")).toBeInTheDocument();
	});

	it("shows a recoverable empty state when nothing matches", async () => {
		const user = userEvent.setup();
		mockSales([paidSale]);

		render(<AccountOrders />);

		await user.type(
			screen.getByRole("searchbox", { name: "Search your purchases" }),
			"no-such-piece",
		);
		expect(
			screen.getByText("No purchases match your search"),
		).toBeInTheDocument();

		await user.click(
			screen.getByRole("button", { name: "Clear search and filters" }),
		);
		expect(screen.getByText("SALE-20261214-ABCD1234")).toBeInTheDocument();
	});

	it("groups purchases by month and labels in-store sales", () => {
		mockSales([paidSale, completedSale]);

		render(<AccountOrders />);

		expect(
			screen.getByRole("heading", { name: "December 2026" }),
		).toBeInTheDocument();
		expect(
			screen.getByRole("heading", { name: "November 2026" }),
		).toBeInTheDocument();
		expect(screen.getByText(/Chuka Main · In-store/)).toBeInTheDocument();
		expect(screen.getByText(/Collected/)).toBeInTheDocument();
	});
});
