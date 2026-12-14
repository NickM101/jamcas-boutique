import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { StaffReturnDialog } from "./staff-return-dialog";
import { makeReturnDetail } from "./test-fixtures";

const hooks = vi.hoisted(() => ({
	useReturnDetail: vi.fn(),
	useReturnAccount: vi.fn(),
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
		error: null as unknown,
		refetch: vi.fn(),
	};
}

const managerRoles = [
	{ role: "MANAGER" as const, branchId: "b1", branchName: "Chuka Main" },
];
const salesRoles = [
	{ role: "SALES" as const, branchId: "b1", branchName: "Chuka Main" },
];

let approve: ReturnType<typeof mutationStub>;
let reject: ReturnType<typeof mutationStub>;

beforeEach(() => {
	vi.clearAllMocks();
	approve = mutationStub();
	reject = mutationStub();
	hooks.useApproveReturn.mockReturnValue(approve);
	hooks.useRejectReturn.mockReturnValue(reject);
	hooks.useReceiveReturn.mockReturnValue(mutationStub());
	hooks.useCompleteReturn.mockReturnValue(mutationStub());
	hooks.useCancelReturn.mockReturnValue(mutationStub());
	hooks.useReturnAccount.mockReturnValue(queryStub({ roles: managerRoles }));
	hooks.useReturnDetail.mockReturnValue(queryStub(makeReturnDetail()));
});

describe("StaffReturnDialog", () => {
	it("hides approval actions from counter staff", () => {
		hooks.useReturnAccount.mockReturnValue(queryStub({ roles: salesRoles }));

		render(<StaffReturnDialog returnId="ret-1" onClose={vi.fn()} />);

		expect(
			screen.queryByRole("button", { name: "Approve" }),
		).not.toBeInTheDocument();
		expect(
			screen.queryByRole("button", { name: "Reject" }),
		).not.toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "Cancel return" }),
		).toBeInTheDocument();
	});

	it("offers approve and reject to a manager at the branch", () => {
		render(<StaffReturnDialog returnId="ret-1" onClose={vi.fn()} />);

		expect(screen.getByRole("button", { name: "Approve" })).toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Reject" })).toBeInTheDocument();
	});

	it("requires a reason before rejecting", async () => {
		const user = userEvent.setup();
		render(<StaffReturnDialog returnId="ret-1" onClose={vi.fn()} />);

		await user.click(screen.getByRole("button", { name: "Reject" }));
		const group = screen.getByRole("group", { name: "Reject?" });
		await user.click(within(group).getByRole("button", { name: "Reject" }));

		expect(
			screen.getByText("Enter a reason for rejecting this return."),
		).toBeInTheDocument();
		expect(reject.mutate).not.toHaveBeenCalled();
	});

	it("rejects with the entered reason", async () => {
		const user = userEvent.setup();
		render(<StaffReturnDialog returnId="ret-1" onClose={vi.fn()} />);

		await user.click(screen.getByRole("button", { name: "Reject" }));
		await user.type(
			screen.getByLabelText("Reason for rejection"),
			"Outside the 14-day window",
		);
		const group = screen.getByRole("group", { name: "Reject?" });
		await user.click(within(group).getByRole("button", { name: "Reject" }));

		expect(reject.mutate).toHaveBeenCalledWith(
			{ returnId: "ret-1", reason: "Outside the 14-day window" },
			expect.objectContaining({ onSuccess: expect.any(Function) }),
		);
	});

	it("summarizes what will be restocked before receiving", async () => {
		const user = userEvent.setup();
		const baseItem = makeReturnDetail().items[0];
		hooks.useReturnDetail.mockReturnValue(
			queryStub(
				makeReturnDetail({
					status: "APPROVED",
					items: [
						baseItem,
						{
							...baseItem,
							id: "ri-2",
							saleItemId: "si-2",
							variantId: "var-2",
							quantity: 1,
							condition: "DAMAGED",
							restock: false,
							unitRefundMinor: 850_000,
							refundMinor: 850_000,
							saleItem: {
								...baseItem.saleItem,
								skuSnapshot: "JCB-SHOES-38-TAN",
								productNameSnapshot: "Lane Sandals",
								sizeSnapshot: "38",
								colourSnapshot: "Tan",
							},
						},
					],
				}),
			),
		);

		render(<StaffReturnDialog returnId="ret-1" onClose={vi.fn()} />);
		await user.click(screen.getByRole("button", { name: "Receive items" }));

		expect(
			screen.getByText(
				"2 item(s) will go back on the shelf (sellable and marked for restock).",
			),
		).toBeInTheDocument();
		expect(
			screen.getByText(
				"1 item(s) will not be restocked (damaged or kept out of stock).",
			),
		).toBeInTheDocument();
	});

	it("shows the refund breakdown and loyalty compensation before completing", async () => {
		const user = userEvent.setup();
		hooks.useReturnDetail.mockReturnValue(
			queryStub(makeReturnDetail({ status: "RECEIVED" })),
		);

		render(<StaffReturnDialog returnId="ret-1" onClose={vi.fn()} />);
		await user.click(
			screen.getByRole("button", { name: "Complete and refund" }),
		);

		const group = screen.getByRole("group", { name: "Complete and refund?" });
		expect(within(group).getAllByText("KES 17,000")).toHaveLength(2);
		expect(
			within(group).getByText(/Loyalty points used as tender/),
		).toBeInTheDocument();
		expect(
			within(group).getByText(
				/points earned on the refunded amount are reversed/,
			),
		).toBeInTheDocument();
	});

	it("surfaces a server error from an action", async () => {
		const user = userEvent.setup();
		approve.error = new Error("Return already approved");
		render(<StaffReturnDialog returnId="ret-1" onClose={vi.fn()} />);

		await user.click(screen.getByRole("button", { name: "Approve" }));
		const group = screen.getByRole("group", { name: "Approve?" });
		await user.click(within(group).getByRole("button", { name: "Approve" }));

		expect(screen.getByText("Return already approved")).toBeInTheDocument();
	});
});
