import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { TransferList } from "./transfer-list";
import type { TransferView } from "./types";

function makeTransfer(overrides: Partial<TransferView> = {}): TransferView {
	return {
		id: "tr-1",
		reference: "TRF-20261214-ABCD1234",
		status: "PENDING",
		fromBranch: { id: "b1", name: "Chuka Main" },
		toBranch: { id: "b2", name: "Chuka Lane" },
		createdAt: "2026-12-14T08:00:00.000Z",
		dispatchedAt: null,
		receivedAt: null,
		cancelledAt: null,
		items: [
			{
				id: "ti-1",
				sku: "JCB-DRESS-M-BLK",
				size: "M",
				colour: "Black",
				quantity: 2,
				product: { name: "Chuka Wrap Dress", styleNumber: "JC-100" },
			},
		],
		...overrides,
	};
}

function renderList(
	overrides: Partial<React.ComponentProps<typeof TransferList>> = {},
) {
	const onDispatch = vi.fn();
	const onReceive = vi.fn();
	const onCancel = vi.fn();
	render(
		<TransferList
			transfers={[makeTransfer()]}
			onDispatch={onDispatch}
			onReceive={onReceive}
			onCancel={onCancel}
			{...overrides}
		/>,
	);
	return { onDispatch, onReceive, onCancel };
}

describe("TransferList", () => {
	it("offers dispatch and cancel for a pending transfer", () => {
		renderList();

		expect(
			screen.getByRole("button", {
				name: "Dispatch TRF-20261214-ABCD1234",
			}),
		).toBeInTheDocument();
		expect(
			screen.getByRole("button", {
				name: "Cancel transfer TRF-20261214-ABCD1234",
			}),
		).toBeInTheDocument();
		expect(
			screen.queryByRole("button", {
				name: "Receive TRF-20261214-ABCD1234",
			}),
		).toBeNull();
	});

	it("offers receive and cancel for a dispatched transfer", () => {
		renderList({ transfers: [makeTransfer({ status: "DISPATCHED" })] });

		expect(
			screen.getByRole("button", {
				name: "Receive TRF-20261214-ABCD1234",
			}),
		).toBeInTheDocument();
		expect(
			screen.getByRole("button", {
				name: "Cancel transfer TRF-20261214-ABCD1234",
			}),
		).toBeInTheDocument();
		expect(
			screen.queryByRole("button", {
				name: "Dispatch TRF-20261214-ABCD1234",
			}),
		).toBeNull();
	});

	it("shows no actions for a received transfer", () => {
		renderList({ transfers: [makeTransfer({ status: "RECEIVED" })] });

		expect(screen.queryByRole("button", { name: /TRF-/ })).toBeNull();
	});

	it("confirms before receiving and calls onReceive once", async () => {
		const user = userEvent.setup();
		const { onReceive } = renderList({
			transfers: [makeTransfer({ status: "DISPATCHED" })],
		});

		await user.click(
			screen.getByRole("button", {
				name: "Receive TRF-20261214-ABCD1234",
			}),
		);

		expect(
			screen.getByRole("dialog", { name: "Receive transfer?" }),
		).toBeInTheDocument();
		expect(screen.getByText(/can only be received once/)).toBeInTheDocument();

		await user.click(screen.getByRole("button", { name: "Receive" }));

		expect(onReceive).toHaveBeenCalledWith("tr-1");
		expect(onReceive).toHaveBeenCalledTimes(1);
	});

	it("explains that cancelling a dispatched transfer restores source stock", async () => {
		const user = userEvent.setup();
		const { onCancel } = renderList({
			transfers: [makeTransfer({ status: "DISPATCHED" })],
		});

		await user.click(
			screen.getByRole("button", {
				name: "Cancel transfer TRF-20261214-ABCD1234",
			}),
		);

		expect(screen.getByText(/returned to Chuka Main/)).toBeInTheDocument();

		await user.click(screen.getByRole("button", { name: "Cancel transfer" }));
		expect(onCancel).toHaveBeenCalledWith("tr-1");
	});

	it("surfaces a state-transition error from the API", () => {
		renderList({
			transfers: [makeTransfer({ status: "RECEIVED" })],
			actionError: Object.assign(
				new Error(
					"Only dispatched transfers can be received (status RECEIVED)",
				),
				{ data: { code: "CONFLICT" } },
			),
		});

		expect(screen.getByRole("alert")).toHaveTextContent(
			"Only dispatched transfers can be received (status RECEIVED)",
		);
	});

	it("shows an empty state when no transfers match", () => {
		renderList({ transfers: [] });

		expect(screen.getByText("No transfers found")).toBeInTheDocument();
	});
});
