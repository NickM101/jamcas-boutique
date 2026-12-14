import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ReportsScreen } from "./reports-screen";
import { queryStub } from "./test-helpers";

const hooks = vi.hoisted(() => ({
	useAdminBranches: vi.fn(),
	useSalesSummary: vi.fn(),
	useTopProducts: vi.fn(),
	useOutstandingSales: vi.fn(),
	useReservationsByStatus: vi.fn(),
}));

vi.mock("./use-admin-ops", () => hooks);

const branches = [{ id: "b1", name: "Chuka Main" }];

const summary = {
	totals: {
		saleCount: 3,
		grossMinor: 850_000,
		discountsMinor: 15_000,
		paidMinor: 500_000,
		outstandingMinor: 335_000,
	},
	byBranch: [
		{
			branchId: "b1",
			branchName: "Chuka Main",
			saleCount: 3,
			grossMinor: 850_000,
			discountsMinor: 15_000,
			paidMinor: 300_000,
			outstandingMinor: 200_000,
		},
	],
	byChannel: [
		{ channel: "POS", saleCount: 2, grossMinor: 500_000, paidMinor: 300_000 },
		{
			channel: "ONLINE",
			saleCount: 1,
			grossMinor: 350_000,
			paidMinor: 200_000,
		},
	],
	byDay: [
		{
			day: "2026-12-10",
			saleCount: 3,
			grossMinor: 850_000,
			paidMinor: 500_000,
		},
	],
};

const topProducts = [
	{
		variantId: "v1",
		sku: "JCB-DRESS-M-BLK",
		productName: "Chuka Wrap Dress",
		quantitySold: 4,
		revenueMinor: 680_000,
	},
];

const outstanding = [
	{
		id: "s1",
		reference: "SALE-20261214-ABCD",
		status: "PAID",
		channel: "POS",
		branchId: "b1",
		branchName: "Chuka Main",
		customerProfileId: "cp1",
		customerName: "Wanjiku Kamau",
		customerAccountName: "Wanjiku",
		totalMinor: 300_000,
		amountPaidMinor: 180_000,
		balanceDueMinor: 120_000,
		createdAt: "2026-12-14T09:00:00.000Z",
		expiresAt: null,
	},
];

const reservations = [
	{ status: "CONFIRMED", total: 2 },
	{ status: "PENDING", total: 1 },
];

beforeEach(() => {
	vi.clearAllMocks();
	hooks.useAdminBranches.mockReturnValue(queryStub(branches));
	hooks.useSalesSummary.mockReturnValue(queryStub(summary));
	hooks.useTopProducts.mockReturnValue(queryStub(topProducts));
	hooks.useOutstandingSales.mockReturnValue(queryStub(outstanding));
	hooks.useReservationsByStatus.mockReturnValue(queryStub(reservations));
});

describe("ReportsScreen", () => {
	it("renders totals and the branch, channel and day breakdowns", () => {
		render(<ReportsScreen />);

		const totals = screen.getByText("Discounts").closest("dl") as HTMLElement;
		expect(within(totals).getByText("KES 8,500")).toBeInTheDocument();
		expect(within(totals).getByText("KES 150")).toBeInTheDocument();

		const branchTable = screen.getByRole("table", { name: "Sales by branch" });
		expect(within(branchTable).getByText("Chuka Main")).toBeInTheDocument();
		expect(within(branchTable).getByText("KES 2,000")).toBeInTheDocument();

		expect(screen.getByText("In-store")).toBeInTheDocument();
		expect(screen.getByText("Online")).toBeInTheDocument();
		expect(screen.getByText("2026-12-10")).toBeInTheDocument();
	});

	it("renders top products, outstanding balances and reservations", () => {
		render(<ReportsScreen />);

		expect(screen.getByText("Chuka Wrap Dress")).toBeInTheDocument();
		expect(screen.getByText("JCB-DRESS-M-BLK")).toBeInTheDocument();
		expect(screen.getByText("KES 6,800")).toBeInTheDocument();

		expect(screen.getByText("SALE-20261214-ABCD")).toBeInTheDocument();
		expect(screen.getByText("KES 1,200")).toBeInTheDocument();

		expect(screen.getByText(/Confirmed/)).toBeInTheDocument();
		expect(screen.getByText(/Pending/)).toBeInTheDocument();
	});

	it("shows empty-state messages for an empty range", () => {
		const emptySummary = {
			totals: {
				saleCount: 0,
				grossMinor: 0,
				discountsMinor: 0,
				paidMinor: 0,
				outstandingMinor: 0,
			},
			byBranch: [],
			byChannel: [],
			byDay: [],
		};
		hooks.useSalesSummary.mockReturnValue(queryStub(emptySummary));
		hooks.useTopProducts.mockReturnValue(queryStub([]));
		hooks.useOutstandingSales.mockReturnValue(queryStub([]));
		hooks.useReservationsByStatus.mockReturnValue(queryStub([]));

		render(<ReportsScreen />);

		expect(
			screen.getByText("No settled sales in this range."),
		).toBeInTheDocument();
		expect(
			screen.getByText("No products sold in this range."),
		).toBeInTheDocument();
		expect(
			screen.getByText("No reservations in this range."),
		).toBeInTheDocument();
		expect(screen.getByText("No outstanding balances.")).toBeInTheDocument();
	});

	it("shows an error with a retry for the sales summary", async () => {
		const user = userEvent.setup();
		const refetch = vi.fn();
		hooks.useSalesSummary.mockReturnValue({
			...queryStub(undefined),
			error: new Error("Database unavailable"),
			refetch,
		});

		render(<ReportsScreen />);

		expect(
			screen.getByRole("heading", { name: "Could not load the sales summary" }),
		).toBeInTheDocument();
		expect(screen.getByText("Database unavailable")).toBeInTheDocument();

		await user.click(screen.getByRole("button", { name: "Try again" }));
		expect(refetch).toHaveBeenCalledTimes(1);
	});

	it("stops querying when the date range is reversed", () => {
		render(<ReportsScreen />);

		fireEvent.change(screen.getByLabelText("From"), {
			target: { value: "2099-01-01" },
		});

		expect(screen.getByRole("alert")).toHaveTextContent(
			"Choose a valid date range",
		);
		expect(screen.queryByRole("heading", { name: "Sales summary" })).toBeNull();
		expect(hooks.useSalesSummary).toHaveBeenLastCalledWith(null, "");
	});
});
