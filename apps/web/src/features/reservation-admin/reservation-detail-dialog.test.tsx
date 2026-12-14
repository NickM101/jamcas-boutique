import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ReservationDetailDialog } from "./reservation-detail-dialog";
import { makeDetail } from "./test-fixtures";

const hooks = vi.hoisted(() => ({
	useReservationDetail: vi.fn(),
	useMarkReady: vi.fn(),
	useCompleteReservation: vi.fn(),
	useMarkNoShow: vi.fn(),
	useOverrideStatus: vi.fn(),
}));

vi.mock("./use-reservations", () => hooks);

type MutationStub = {
	mutate: ReturnType<typeof vi.fn>;
	reset: ReturnType<typeof vi.fn>;
	error: unknown;
	isPending: boolean;
};

let mutations: {
	markReady: MutationStub;
	complete: MutationStub;
	noShow: MutationStub;
	override: MutationStub;
};

function mutationStub(): MutationStub {
	return {
		mutate: vi.fn(),
		reset: vi.fn(),
		error: null,
		isPending: false,
	};
}

beforeEach(() => {
	mutations = {
		markReady: mutationStub(),
		complete: mutationStub(),
		noShow: mutationStub(),
		override: mutationStub(),
	};
	hooks.useMarkReady.mockImplementation(() => mutations.markReady);
	hooks.useCompleteReservation.mockImplementation(() => mutations.complete);
	hooks.useMarkNoShow.mockImplementation(() => mutations.noShow);
	hooks.useOverrideStatus.mockImplementation(() => mutations.override);
	hooks.useReservationDetail.mockReturnValue({
		data: makeDetail(),
		isPending: false,
		error: null,
		refetch: vi.fn(),
	});
});

function renderDialog() {
	return render(
		<ReservationDetailDialog reservationId="rsv-1" onClose={vi.fn()} />,
	);
}

describe("ReservationDetailDialog", () => {
	it("renders items with SKUs, allocation state and the status history", () => {
		renderDialog();

		expect(
			screen.getByRole("dialog", {
				name: "Reservation RSV-20261214-ABCD1234",
			}),
		).toBeInTheDocument();
		expect(screen.getByText("Chuka Wrap Dress")).toBeInTheDocument();
		expect(screen.getAllByText(/JCB-DRESS-M-BLK/).length).toBeGreaterThan(0);
		const items = screen.getByRole("region", {
			name: "Items and allocations",
		});
		expect(within(items).getAllByText("Held")).toHaveLength(2);
		expect(screen.getByText(/Created.*Confirmed/)).toBeInTheDocument();
		expect(screen.getByText("Garments pressed")).toBeInTheDocument();
	});

	it("shows the inventory identity behind each allocation", () => {
		renderDialog();

		const held = screen.getByRole("row", { name: /JCB-DRESS-M-BLK/ });
		expect(within(held).getByText("Chuka Main")).toBeInTheDocument();
		expect(within(held).getByText("M · Black")).toBeInTheDocument();
		expect(within(held).getByText("2")).toBeInTheDocument();
		expect(within(held).getByText("Held")).toBeInTheDocument();
		expect(
			within(held).getByText(/JCB-DRESS-M-BLK-000001/),
		).toBeInTheDocument();

		const released = screen.getByRole("row", { name: /JCB-SHOES-38-TAN/ });
		expect(within(released).getByText("Chuka Main")).toBeInTheDocument();
		expect(within(released).getByText("38 · Tan")).toBeInTheDocument();
		expect(within(released).getByText("1")).toBeInTheDocument();
		expect(within(released).queryByText("Held")).toBeNull();
		expect(
			within(released).getByText(/JCB-SHOES-38-TAN-000001 \(released\)/),
		).toBeInTheDocument();
	});

	it("offers every valid action for a confirmed reservation", () => {
		hooks.useReservationDetail.mockReturnValue({
			data: makeDetail({ status: "CONFIRMED" }),
			isPending: false,
			error: null,
			refetch: vi.fn(),
		});
		renderDialog();

		expect(
			screen.getByRole("button", { name: "Mark ready" }),
		).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "Complete fitting" }),
		).toBeInTheDocument();
		expect(screen.getByRole("button", { name: "No-show" })).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "Override status" }),
		).toBeInTheDocument();
	});

	it("does not offer 'Mark ready' once the reservation is ready", () => {
		renderDialog();

		expect(screen.queryByRole("button", { name: "Mark ready" })).toBeNull();
		expect(
			screen.getByRole("button", { name: "Complete fitting" }),
		).toBeInTheDocument();
		expect(screen.getByRole("button", { name: "No-show" })).toBeInTheDocument();
	});

	it("only offers an override for a completed reservation", () => {
		hooks.useReservationDetail.mockReturnValue({
			data: makeDetail({ status: "COMPLETED" }),
			isPending: false,
			error: null,
			refetch: vi.fn(),
		});
		renderDialog();

		expect(
			screen.getByRole("button", { name: "Override status" }),
		).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Mark ready" })).toBeNull();
		expect(
			screen.queryByRole("button", { name: "Complete fitting" }),
		).toBeNull();
		expect(screen.queryByRole("button", { name: "No-show" })).toBeNull();
	});

	it("confirms before completing the fitting", async () => {
		const user = userEvent.setup();
		renderDialog();

		await user.click(screen.getByRole("button", { name: "Complete fitting" }));

		const panel = screen.getByRole("group", { name: "Complete fitting?" });
		expect(
			within(panel).getByText(/reserved stock is released/),
		).toBeInTheDocument();

		await user.click(
			within(panel).getByRole("button", { name: "Complete fitting" }),
		);

		expect(mutations.complete.mutate).toHaveBeenCalledTimes(1);
		expect(mutations.complete.mutate.mock.calls[0]?.[0]).toEqual({
			reservationId: "rsv-1",
		});
	});

	it("requires a different status and a reason for an override", async () => {
		const user = userEvent.setup();
		renderDialog();

		await user.click(screen.getByRole("button", { name: "Override status" }));
		await user.click(screen.getByRole("button", { name: "Apply override" }));

		expect(screen.getByText("Choose a status.")).toBeInTheDocument();
		expect(
			screen.getByText("Enter a reason for the override."),
		).toBeInTheDocument();
		expect(mutations.override.mutate).not.toHaveBeenCalled();

		// A whitespace-only reason is still empty.
		await user.selectOptions(screen.getByLabelText("New status"), "CANCELLED");
		await user.type(screen.getByLabelText("Reason"), "   ");
		await user.click(screen.getByRole("button", { name: "Apply override" }));

		expect(
			screen.getByText("Enter a reason for the override."),
		).toBeInTheDocument();
		expect(mutations.override.mutate).not.toHaveBeenCalled();
	});

	it("submits an override with the selected status and trimmed reason", async () => {
		const user = userEvent.setup();
		renderDialog();

		await user.click(screen.getByRole("button", { name: "Override status" }));
		await user.selectOptions(screen.getByLabelText("New status"), "CANCELLED");
		await user.type(
			screen.getByLabelText("Reason"),
			"  Customer called to cancel  ",
		);
		await user.click(screen.getByRole("button", { name: "Apply override" }));

		expect(mutations.override.mutate).toHaveBeenCalledTimes(1);
		expect(mutations.override.mutate.mock.calls[0]?.[0]).toEqual({
			reservationId: "rsv-1",
			status: "CANCELLED",
			reason: "Customer called to cancel",
		});
	});

	it("does not offer the current status as an override target", async () => {
		const user = userEvent.setup();
		renderDialog();

		await user.click(screen.getByRole("button", { name: "Override status" }));

		const select = screen.getByLabelText("New status");
		expect(within(select).queryByRole("option", { name: "Ready" })).toBeNull();
		expect(
			within(select).getByRole("option", { name: "Cancelled" }),
		).toBeInTheDocument();
	});

	it("shows the priority fee amount and status on the detail", () => {
		hooks.useReservationDetail.mockReturnValue({
			data: makeDetail({ priorityFeeStatus: "PAID", priorityFeeMinor: 20000 }),
			isPending: false,
			error: null,
			refetch: vi.fn(),
		});
		renderDialog();

		expect(screen.getByText("KES 200")).toBeInTheDocument();
		expect(screen.getByText("Paid")).toBeInTheDocument();
	});

	it("shows a pending priority payment on the detail", () => {
		hooks.useReservationDetail.mockReturnValue({
			data: makeDetail({
				status: "PENDING",
				priorityFeeStatus: "PENDING",
				priorityFeeMinor: 20000,
			}),
			isPending: false,
			error: null,
			refetch: vi.fn(),
		});
		renderDialog();

		expect(screen.getByText("KES 200")).toBeInTheDocument();
		expect(screen.getByText("Pending payment")).toBeInTheDocument();
	});

	it("shows a state-transition error from the API verbatim", () => {
		mutations.override.error = Object.assign(
			new Error("Cannot move a reservation from READY to PENDING"),
			{ data: { code: "CONFLICT" } },
		);
		renderDialog();

		expect(screen.getByRole("alert")).toHaveTextContent(
			"Cannot move a reservation from READY to PENDING",
		);
	});

	it("explains a FORBIDDEN action without assuming the client knows the role", () => {
		mutations.markReady.error = Object.assign(
			new Error("You do not have permission for this branch"),
			{ data: { code: "FORBIDDEN" } },
		);
		renderDialog();

		expect(screen.getByRole("alert")).toHaveTextContent(
			"You do not have permission for this branch",
		);
		expect(
			screen.getByText(/does not have the required role at this branch/),
		).toBeInTheDocument();
	});

	it("shows a not-authorized state when staffGet is FORBIDDEN", () => {
		hooks.useReservationDetail.mockReturnValue({
			data: undefined,
			isPending: false,
			error: Object.assign(
				new Error("You do not have permission for this branch"),
				{ data: { code: "FORBIDDEN" } },
			),
			refetch: vi.fn(),
		});
		renderDialog();

		expect(
			screen.getByRole("heading", { name: "Not authorized" }),
		).toBeInTheDocument();
	});
});
