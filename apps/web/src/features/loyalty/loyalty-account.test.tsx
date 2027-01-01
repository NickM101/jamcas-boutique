import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { LoyaltyAccount } from "./loyalty-account";
import type { LoyaltyRuleView, LoyaltyTransactionView } from "./types";

const { useLoyaltySummary } = vi.hoisted(() => ({
	useLoyaltySummary: vi.fn(),
}));

vi.mock("./use-loyalty", () => ({ useLoyaltySummary }));

const rule: LoyaltyRuleView = {
	earnRatePointsPerHundred: 1,
	redeemValueMinorPerPoint: 100,
	minRedeemPoints: 100,
	maxRedeemPercent: 50,
};

const earned: LoyaltyTransactionView = {
	id: "lt-1",
	type: "EARN",
	pointsDelta: 120,
	balanceAfter: 320,
	reason: "Earned on sale SALE-20261214-ABCD1234",
	createdAt: "2026-12-14T09:00:00.000Z",
};

const redeemed: LoyaltyTransactionView = {
	id: "lt-2",
	type: "REDEEM",
	pointsDelta: -100,
	balanceAfter: 220,
	reason: "Redeemed on sale SALE-20261213-EFGH5678",
	createdAt: "2026-12-13T09:00:00.000Z",
};

describe("LoyaltyAccount", () => {
	beforeEach(() => {
		useLoyaltySummary.mockReset();
	});

	it("shows a loading state", () => {
		useLoyaltySummary.mockReturnValue({ isPending: true });

		render(<LoyaltyAccount />);

		expect(screen.getByRole("status")).toHaveAttribute("aria-busy", "true");
	});

	it("shows an error state with a retry", async () => {
		const user = userEvent.setup();
		const refetch = vi.fn();
		useLoyaltySummary.mockReturnValue({
			isPending: false,
			isError: true,
			error: new Error("Database unavailable"),
			refetch,
		});

		render(<LoyaltyAccount />);

		expect(
			screen.getByRole("heading", { name: "Could not load your loyalty" }),
		).toBeInTheDocument();
		expect(screen.getByText("Database unavailable")).toBeInTheDocument();

		await user.click(screen.getByRole("button", { name: "Try again" }));
		expect(refetch).toHaveBeenCalledTimes(1);
	});

	it("shows empty programme and ledger states", () => {
		useLoyaltySummary.mockReturnValue({
			isPending: false,
			isError: false,
			data: { pointsBalance: 0, rule: null, transactions: [] },
		});

		render(<LoyaltyAccount />);

		expect(
			screen.getByText("Loyalty programme unavailable"),
		).toBeInTheDocument();
		expect(screen.getByText("No points activity yet")).toBeInTheDocument();
	});

	it("shows progress to the minimum redemption below the threshold", () => {
		useLoyaltySummary.mockReturnValue({
			isPending: false,
			isError: false,
			data: { pointsBalance: 40, rule, transactions: [] },
		});

		render(<LoyaltyAccount />);

		const progress = screen.getByRole("progressbar", {
			name: "Progress to the minimum redemption",
		});
		expect(progress).toHaveAttribute("aria-valuenow", "40");
		expect(progress).toHaveAttribute("aria-valuemax", "100");
		expect(
			screen.getByText(/Earn 60 more points to reach the 100 point minimum/),
		).toBeInTheDocument();
	});

	it("shows the balance, the rule summary and the ledger", () => {
		useLoyaltySummary.mockReturnValue({
			isPending: false,
			isError: false,
			data: {
				pointsBalance: 220,
				rule,
				transactions: [earned, redeemed],
			},
		});

		render(<LoyaltyAccount />);

		expect(screen.getByText("220")).toBeInTheDocument();
		expect(screen.getByText(/worth KES 220/)).toBeInTheDocument();
		expect(
			screen.getByText(/enough points to redeem on your next purchase/),
		).toBeInTheDocument();
		expect(
			screen.getByText(/Earn 1 point for every KES 100 you spend/),
		).toBeInTheDocument();
		expect(
			screen.getByText(/Each point is worth KES 1 when you redeem it/),
		).toBeInTheDocument();
		expect(
			screen.getByText(/Redeem at least 100 points in one purchase/),
		).toBeInTheDocument();
		expect(
			screen.getByText(/Points can cover up to 50% of a sale/),
		).toBeInTheDocument();

		expect(screen.getByText("Earned")).toBeInTheDocument();
		expect(screen.getByText("Redeemed")).toBeInTheDocument();
		expect(screen.getByText("+120 points")).toBeInTheDocument();
		expect(screen.getByText("-100 points")).toBeInTheDocument();
		expect(
			screen.getByText(/Earned on sale SALE-20261214-ABCD1234/),
		).toBeInTheDocument();
		expect(screen.getByText(/Balance after 320 points/)).toBeInTheDocument();
	});
});
