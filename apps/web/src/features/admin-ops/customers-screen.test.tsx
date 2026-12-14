import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { CustomersScreen } from "./customers-screen";
import { queryStub } from "./test-helpers";

const hooks = vi.hoisted(() => ({
	useAdminCustomers: vi.fn(),
	useAdminCustomer: vi.fn(),
}));

vi.mock("./use-admin-ops", () => hooks);

const customer = {
	id: "cp1",
	userId: "u1",
	fullName: "Wanjiku Kamau",
	displayName: "Wanjiku",
	phone: "+254700000001",
	email: "wanjiku@example.test",
	engagementOptOut: false,
	createdAt: "2026-01-01T00:00:00.000Z",
	reservationCount: 3,
	saleCount: 2,
};

const detail = {
	...customer,
	recentReservations: [
		{
			id: "r1",
			reference: "RSV-20261214-ABCD1234",
			status: "CONFIRMED",
			expiresAt: null,
			createdAt: "2026-12-14T09:00:00.000Z",
		},
	],
	recentSales: [
		{
			id: "s1",
			reference: "SALE-20261214-EFGH5678",
			status: "PAID",
			channel: "POS",
			totalMinor: 250_000,
			amountPaidMinor: 250_000,
			balanceDueMinor: 0,
			createdAt: "2026-12-14T10:00:00.000Z",
		},
	],
};

beforeEach(() => {
	vi.clearAllMocks();
	hooks.useAdminCustomers.mockReturnValue(
		queryStub({ items: [customer], total: 1 }),
	);
	hooks.useAdminCustomer.mockReturnValue(queryStub(detail));
});

describe("CustomersScreen", () => {
	it("searches by name, phone or email", async () => {
		const user = userEvent.setup();
		render(<CustomersScreen />);

		await user.type(screen.getByLabelText("Search customers"), "wanjiku");
		await user.click(screen.getByRole("button", { name: "Search" }));

		expect(hooks.useAdminCustomers).toHaveBeenLastCalledWith({
			search: "wanjiku",
			limit: 20,
			offset: 0,
		});
	});

	it("lists customer counts and opens the read-only detail", async () => {
		const user = userEvent.setup();
		render(<CustomersScreen />);

		expect(screen.getByText("3 reservations · 2 sales")).toBeInTheDocument();

		await user.click(screen.getByRole("button", { name: "View details" }));

		expect(hooks.useAdminCustomer).toHaveBeenLastCalledWith("cp1");
		const dialog = screen.getByRole("dialog", { name: "Customer details" });
		expect(within(dialog).getByText("Wanjiku Kamau")).toBeInTheDocument();
		expect(
			within(dialog).getByText("wanjiku@example.test"),
		).toBeInTheDocument();
		expect(within(dialog).getByText("+254700000001")).toBeInTheDocument();
		expect(
			within(dialog).getByText("RSV-20261214-ABCD1234"),
		).toBeInTheDocument();
		expect(
			within(dialog).getByText("SALE-20261214-EFGH5678"),
		).toBeInTheDocument();
		expect(within(dialog).getByText("KES 2,500")).toBeInTheDocument();
	});

	it("shows a loading state in the detail dialog", async () => {
		const user = userEvent.setup();
		hooks.useAdminCustomer.mockReturnValue({
			...queryStub(undefined),
			isPending: true,
		});
		render(<CustomersScreen />);

		await user.click(screen.getByRole("button", { name: "View details" }));

		const dialog = screen.getByRole("dialog", { name: "Customer details" });
		expect(within(dialog).getByRole("status")).toHaveAttribute(
			"aria-busy",
			"true",
		);
	});

	it("shows empty and error states for the list", () => {
		hooks.useAdminCustomers.mockReturnValue(queryStub({ items: [], total: 0 }));
		const { unmount } = render(<CustomersScreen />);
		expect(screen.getByText("No customers found.")).toBeInTheDocument();
		unmount();

		hooks.useAdminCustomers.mockReturnValue({
			...queryStub(undefined),
			error: new Error("Database unavailable"),
		});
		render(<CustomersScreen />);
		expect(
			screen.getByRole("heading", { name: "Could not load customers" }),
		).toBeInTheDocument();
	});
});
