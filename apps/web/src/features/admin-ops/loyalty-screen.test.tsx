import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { LoyaltyScreen } from "./loyalty-screen";
import {
	accountWith,
	mutationStub,
	ownerAccount,
	queryStub,
} from "./test-helpers";

const hooks = vi.hoisted(() => ({
	useAdminAccount: vi.fn(),
	useLoyaltyRules: vi.fn(),
	useCreateLoyaltyRule: vi.fn(),
}));

vi.mock("./use-admin-ops", () => hooks);

const rule = {
	id: "lr1",
	earnRatePointsPerHundred: 2,
	redeemValueMinorPerPoint: 100,
	minRedeemPoints: 100,
	maxRedeemPercent: 50,
	effectiveFrom: "2020-01-01T00:00:00.000Z",
	effectiveTo: null,
	createdAt: "2020-01-01T00:00:00.000Z",
};

let createRule: ReturnType<typeof mutationStub>;

beforeEach(() => {
	vi.clearAllMocks();
	createRule = mutationStub();

	hooks.useAdminAccount.mockReturnValue(queryStub(ownerAccount()));
	hooks.useLoyaltyRules.mockReturnValue(queryStub([rule]));
	hooks.useCreateLoyaltyRule.mockReturnValue(createRule);
});

describe("LoyaltyScreen", () => {
	it("shows the effective-dated rules table", () => {
		render(<LoyaltyScreen />);

		expect(screen.getByText("2 pt per KES 100")).toBeInTheDocument();
		expect(screen.getByText("KES 1 per point")).toBeInTheDocument();
		expect(screen.getByText("100 points")).toBeInTheDocument();
		expect(screen.getByText("50%")).toBeInTheDocument();
		expect(screen.getByText("Current")).toBeInTheDocument();
	});

	it("hides the new-rule action from non-owners", () => {
		hooks.useAdminAccount.mockReturnValue(
			queryStub(
				accountWith({
					role: "MANAGER",
					branchId: "b1",
					branchName: "Chuka Main",
				}),
			),
		);

		render(<LoyaltyScreen />);

		expect(screen.queryByRole("button", { name: "New rule" })).toBeNull();
	});

	it("validates the rule dialog and submits parsed values", async () => {
		const user = userEvent.setup();
		render(<LoyaltyScreen />);

		await user.click(screen.getByRole("button", { name: "New rule" }));
		const dialog = screen.getByRole("dialog", { name: "New loyalty rule" });

		const maxPercent = within(dialog).getByLabelText("Max % of sale");
		await user.clear(maxPercent);
		await user.type(maxPercent, "150");

		expect(
			within(dialog).getByText("Maximum percent must be between 0 and 100."),
		).toBeInTheDocument();
		expect(
			within(dialog).getByRole("button", { name: "Create rule" }),
		).toBeDisabled();

		await user.clear(maxPercent);
		await user.type(maxPercent, "60");
		await user.clear(
			within(dialog).getByLabelText("Redemption value per point (KES)"),
		);
		await user.type(
			within(dialog).getByLabelText("Redemption value per point (KES)"),
			"2",
		);
		await user.click(
			within(dialog).getByRole("button", { name: "Create rule" }),
		);

		expect(createRule.mutate).toHaveBeenCalledWith(
			expect.objectContaining({
				earnRatePointsPerHundred: 1,
				redeemValueMinorPerPoint: 200,
				minRedeemPoints: 100,
				maxRedeemPercent: 60,
				effectiveFrom: expect.any(Date),
			}),
			expect.objectContaining({ onSuccess: expect.any(Function) }),
		);
	});

	it("surfaces server errors in the rule dialog", async () => {
		const user = userEvent.setup();
		hooks.useCreateLoyaltyRule.mockReturnValue({
			...createRule,
			error: Object.assign(
				new Error("The effective window must end after it starts"),
				{
					data: { code: "BAD_REQUEST" },
				},
			),
		});
		render(<LoyaltyScreen />);

		await user.click(screen.getByRole("button", { name: "New rule" }));

		expect(screen.getByRole("alert")).toHaveTextContent(
			"The effective window must end after it starts",
		);
	});
});
