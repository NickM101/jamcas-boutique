import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { StaffReturnsScreen } from "./staff-returns-screen";
import { makeReturnDetail, makeReturnSummary } from "./test-fixtures";

const hooks = vi.hoisted(() => ({
	useReturnBranches: vi.fn(),
	useStaffReturns: vi.fn(),
	useReturnDetail: vi.fn(),
	useReturnAccount: vi.fn(),
	useSaleForReturn: vi.fn(),
	useApproveReturn: vi.fn(),
	useRejectReturn: vi.fn(),
	useReceiveReturn: vi.fn(),
	useCompleteReturn: vi.fn(),
	useCancelReturn: vi.fn(),
}));

vi.mock("./use-returns", () => hooks);

function mutationStub() {
	return {
		mutate: vi.fn(),
		error: null as unknown,
		isPending: false,
		reset: vi.fn(),
	};
}

function queryStub<T>(data: T) {
	return {
		data,
		isPending: false,
		isFetching: false,
		error: null as unknown,
		refetch: vi.fn(),
	};
}

const branches = [
	{ id: "b1", name: "Chuka Main" },
	{ id: "b2", name: "Chuka Lane" },
];

beforeEach(() => {
	vi.clearAllMocks();
	hooks.useReturnBranches.mockReturnValue(queryStub(branches));
	hooks.useStaffReturns.mockReturnValue(queryStub([makeReturnSummary()]));
	hooks.useReturnDetail.mockReturnValue(queryStub(makeReturnDetail()));
	hooks.useReturnAccount.mockReturnValue(queryStub({ roles: [] }));
	hooks.useSaleForReturn.mockReturnValue(queryStub({ items: [] }));
	hooks.useApproveReturn.mockReturnValue(mutationStub());
	hooks.useRejectReturn.mockReturnValue(mutationStub());
	hooks.useReceiveReturn.mockReturnValue(mutationStub());
	hooks.useCompleteReturn.mockReturnValue(mutationStub());
	hooks.useCancelReturn.mockReturnValue(mutationStub());
});

describe("StaffReturnsScreen", () => {
	it("shows a loading state", () => {
		hooks.useStaffReturns.mockReturnValue({ isPending: true });

		render(<StaffReturnsScreen />);

		expect(screen.getByRole("status")).toHaveAttribute("aria-busy", "true");
	});

	it("shows an error state with a retry", async () => {
		const user = userEvent.setup();
		const refetch = vi.fn();
		hooks.useStaffReturns.mockReturnValue({
			isPending: false,
			error: new Error("Database unavailable"),
			refetch,
		});

		render(<StaffReturnsScreen />);

		expect(
			screen.getByRole("heading", { name: "Could not load returns" }),
		).toBeInTheDocument();
		await user.click(screen.getByRole("button", { name: "Try again" }));
		expect(refetch).toHaveBeenCalledTimes(1);
	});

	it("shows the empty state", () => {
		hooks.useStaffReturns.mockReturnValue(queryStub([]));

		render(<StaffReturnsScreen />);

		expect(screen.getByText("No returns found")).toBeInTheDocument();
	});

	it("lists returns and opens the detail dialog", async () => {
		const user = userEvent.setup();
		render(<StaffReturnsScreen />);

		expect(screen.getByText("RET-20261214-ABCD1234")).toBeInTheDocument();
		expect(screen.getByText(/SALE-20261214-ABCD1234/)).toBeInTheDocument();
		expect(screen.getAllByText("Requested").length).toBeGreaterThan(0);

		await user.click(screen.getByRole("button", { name: "Open return" }));

		expect(
			screen.getByRole("heading", { name: "Return RET-20261214-ABCD1234" }),
		).toBeInTheDocument();
	});

	it("filters by branch and status and resets the page", async () => {
		const user = userEvent.setup();
		render(<StaffReturnsScreen />);

		await user.selectOptions(screen.getByLabelText("Branch"), "Chuka Lane");
		await user.selectOptions(screen.getByLabelText("Status"), "APPROVED");

		expect(hooks.useStaffReturns).toHaveBeenLastCalledWith({
			branchId: "b2",
			status: "APPROVED",
			limit: 21,
			offset: 0,
		});
	});

	it("paginates forward only when another page exists", async () => {
		const user = userEvent.setup();
		hooks.useStaffReturns.mockReturnValue(
			queryStub(
				Array.from({ length: 21 }, (_, index) =>
					makeReturnSummary({
						id: `ret-${index}`,
						reference: `RET-20261214-${index.toString().padStart(8, "0")}`,
					}),
				),
			),
		);

		render(<StaffReturnsScreen />);

		const next = screen.getByRole("button", { name: "Next" });
		expect(next).toBeEnabled();

		await user.click(next);

		expect(hooks.useStaffReturns).toHaveBeenLastCalledWith({
			branchId: null,
			status: "ALL",
			limit: 21,
			offset: 20,
		});
		expect(screen.getByRole("button", { name: "Previous" })).toBeEnabled();
	});

	it("disables next on a short page", () => {
		render(<StaffReturnsScreen />);

		expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
		expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
	});
});
