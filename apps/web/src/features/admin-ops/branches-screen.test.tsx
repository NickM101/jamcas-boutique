import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { BranchesScreen } from "./branches-screen";
import {
	accountWith,
	mutationStub,
	ownerAccount,
	queryStub,
} from "./test-helpers";

const hooks = vi.hoisted(() => ({
	useAdminAccount: vi.fn(),
	useAdminBranches: vi.fn(),
	useBranchSettings: vi.fn(),
	useCreateBranch: vi.fn(),
	useUpdateBranch: vi.fn(),
	useUpdateBranchSettings: vi.fn(),
}));

vi.mock("./use-admin-ops", () => hooks);

const branch = {
	id: "b1",
	name: "Chuka Main",
	address: "Lane 1",
	phone: "+254700000001",
	active: true,
};

const settings = {
	id: "s1",
	branchId: "b1",
	timezone: "Africa/Nairobi",
	openingTime: "09:00:00",
	closingTime: "18:00:00",
	closedWeekdays: [0],
	appointmentSlotMinutes: 45,
	fittingCapacity: 2,
	holdGraceMinutes: 30,
	pendingExpiryHours: 24,
	requiresReservationConfirmation: false,
	maxDiscountPercent: 10,
	onlineSaleHoldMinutes: 30,
};

let updateSettings: ReturnType<typeof mutationStub>;

beforeEach(() => {
	vi.clearAllMocks();
	updateSettings = mutationStub();

	hooks.useAdminAccount.mockReturnValue(queryStub(ownerAccount()));
	hooks.useAdminBranches.mockReturnValue(queryStub([branch]));
	hooks.useBranchSettings.mockReturnValue(queryStub(settings));
	hooks.useCreateBranch.mockReturnValue(mutationStub());
	hooks.useUpdateBranch.mockReturnValue(mutationStub());
	hooks.useUpdateBranchSettings.mockReturnValue(updateSettings);
});

describe("BranchesScreen", () => {
	it("lists each branch with its settings", () => {
		render(<BranchesScreen />);

		expect(screen.getByText("Chuka Main")).toBeInTheDocument();
		expect(screen.getByLabelText("Timezone")).toHaveValue("Africa/Nairobi");
		expect(screen.getByLabelText("Opens")).toHaveValue("09:00");
		expect(screen.getByLabelText("Closes")).toHaveValue("18:00");
		expect(screen.getByLabelText("Fitting capacity")).toHaveValue(2);
	});

	it("blocks saving when the closing time is before opening", () => {
		render(<BranchesScreen />);

		fireEvent.change(screen.getByLabelText("Closes"), {
			target: { value: "08:00" },
		});

		expect(
			screen.getByText("Closing time must be after opening time."),
		).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "Save settings" }),
		).toBeDisabled();
	});

	it("rejects out-of-range numeric settings", () => {
		render(<BranchesScreen />);

		fireEvent.change(screen.getByLabelText("Max discount (%)"), {
			target: { value: "150" },
		});

		expect(
			screen.getByText("Discount ceiling must be between 0 and 100."),
		).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "Save settings" }),
		).toBeDisabled();
	});

	it("disables editing for non-owners", () => {
		hooks.useAdminAccount.mockReturnValue(
			queryStub(
				accountWith({
					role: "MANAGER",
					branchId: "b1",
					branchName: "Chuka Main",
				}),
			),
		);

		render(<BranchesScreen />);

		expect(
			screen.getByText("Only the owner can change branch settings."),
		).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "Save settings" }),
		).toBeDisabled();
		expect(screen.queryByRole("button", { name: "New branch" })).toBeNull();
		expect(screen.queryByRole("button", { name: "Edit branch" })).toBeNull();
	});

	it("saves the parsed settings as numbers", async () => {
		const user = userEvent.setup();
		render(<BranchesScreen />);

		fireEvent.change(screen.getByLabelText("Max discount (%)"), {
			target: { value: "15" },
		});
		await user.click(screen.getByRole("button", { name: "Save settings" }));

		expect(updateSettings.mutate).toHaveBeenCalledWith(
			expect.objectContaining({
				branchId: "b1",
				timezone: "Africa/Nairobi",
				openingTime: "09:00",
				closingTime: "18:00",
				closedWeekdays: [0],
				appointmentSlotMinutes: 45,
				fittingCapacity: 2,
				maxDiscountPercent: 15,
				onlineSaleHoldMinutes: 30,
			}),
			expect.objectContaining({ onSuccess: expect.any(Function) }),
		);
	});

	it("surfaces server errors from the settings mutation", () => {
		hooks.useUpdateBranchSettings.mockReturnValue({
			...updateSettings,
			error: Object.assign(new Error("Opening time must be before closing"), {
				data: { code: "BAD_REQUEST" },
			}),
		});

		render(<BranchesScreen />);

		expect(screen.getByRole("alert")).toHaveTextContent(
			"Opening time must be before closing",
		);
	});
});
