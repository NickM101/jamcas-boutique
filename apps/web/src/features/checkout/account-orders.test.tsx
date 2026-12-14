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

const sale = {
	id: "s1",
	reference: "SALE-20261214-ABCD1234",
	status: "PAID",
	createdAt: "2026-12-14T06:00:00.000Z",
	totalMinor: 1_700_000,
	branch: { id: "b1", name: "Chuka Main" },
	items: [{ id: "i1", quantity: 2 }],
};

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
			screen.getByRole("heading", { name: "Could not load your orders" }),
		).toBeInTheDocument();
		expect(screen.getByText("Database unavailable")).toBeInTheDocument();

		await user.click(screen.getByRole("button", { name: "Try again" }));
		expect(refetch).toHaveBeenCalledTimes(1);
	});

	it("shows the empty state when there are no orders", () => {
		useMySales.mockReturnValue({ isPending: false, isError: false, data: [] });

		render(<AccountOrders />);

		expect(screen.getByText("No orders yet")).toBeInTheDocument();
	});

	it("lists orders with reference, status, total and a detail link", () => {
		useMySales.mockReturnValue({
			isPending: false,
			isError: false,
			data: [
				sale,
				{
					...sale,
					id: "s2",
					reference: "SALE-20261213-EFGH5678",
					status: "PENDING_PAYMENT",
					totalMinor: 450_050,
					items: [{ id: "i2", quantity: 1 }],
				},
			],
		});

		render(<AccountOrders />);

		expect(screen.getByText("SALE-20261214-ABCD1234")).toBeInTheDocument();
		expect(screen.getByText("SALE-20261213-EFGH5678")).toBeInTheDocument();
		expect(screen.getByText("Paid")).toBeInTheDocument();
		expect(screen.getByText("Awaiting payment")).toBeInTheDocument();
		expect(screen.getByText(/17,000\.00/)).toBeInTheDocument();
		expect(
			screen.getAllByRole("link", { name: "View order" })[0],
		).toHaveAttribute("href", "/checkout/SALE-20261214-ABCD1234");
	});
});
