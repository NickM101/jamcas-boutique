import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { AdjustStockDialog } from "./adjust-stock-dialog";
import type { InventoryRow } from "./types";

const row: InventoryRow = {
	inventoryId: "inv-1",
	variantId: "var-1",
	sku: "JCB-DRESS-M-BLK",
	productName: "Chuka Wrap Dress",
	styleNumber: "JC-100",
	size: "M",
	colour: "Black",
	quantityOnHand: 8,
	quantityReserved: 2,
	available: 6,
	reorderLevel: 3,
	updatedAt: "2026-12-14T09:30:00.000Z",
};

function renderDialog(
	overrides: Partial<React.ComponentProps<typeof AdjustStockDialog>> = {},
) {
	const onSubmit = vi.fn();
	const onClose = vi.fn();
	render(
		<AdjustStockDialog
			open
			row={row}
			onClose={onClose}
			onSubmit={onSubmit}
			isPending={false}
			error={null}
			{...overrides}
		/>,
	);
	return { onSubmit, onClose };
}

describe("AdjustStockDialog", () => {
	it("renders a labelled form with the selected variant summary", () => {
		renderDialog();

		expect(
			screen.getByRole("dialog", { name: "Adjust stock" }),
		).toBeInTheDocument();
		expect(screen.getByLabelText("Quantity change")).toBeInTheDocument();
		expect(screen.getByLabelText("Reason code")).toBeInTheDocument();
		expect(screen.getByLabelText("Note (optional)")).toBeInTheDocument();
		expect(screen.getByText(/JCB-DRESS-M-BLK/)).toBeInTheDocument();
	});

	it("blocks submission with field errors when the form is empty", async () => {
		const user = userEvent.setup();
		const { onSubmit } = renderDialog();

		await user.click(screen.getByRole("button", { name: "Save adjustment" }));

		expect(
			screen.getByText("Enter a whole number (negative to remove)."),
		).toBeInTheDocument();
		expect(screen.getByText("Choose a reason code.")).toBeInTheDocument();
		expect(onSubmit).not.toHaveBeenCalled();
	});

	it("rejects a zero adjustment", async () => {
		const user = userEvent.setup();
		const { onSubmit } = renderDialog();

		await user.type(screen.getByLabelText("Quantity change"), "0");
		await user.selectOptions(screen.getByLabelText("Reason code"), "DAMAGED");
		await user.click(screen.getByRole("button", { name: "Save adjustment" }));

		expect(
			screen.getByText("Adjustment must not be zero."),
		).toBeInTheDocument();
		expect(onSubmit).not.toHaveBeenCalled();
	});

	it("submits a valid negative adjustment with reason and note", async () => {
		const user = userEvent.setup();
		const { onSubmit } = renderDialog();

		await user.type(screen.getByLabelText("Quantity change"), "-2");
		await user.selectOptions(screen.getByLabelText("Reason code"), "DAMAGED");
		await user.type(
			screen.getByLabelText("Note (optional)"),
			"Two damaged on arrival",
		);
		await user.click(screen.getByRole("button", { name: "Save adjustment" }));

		expect(onSubmit).toHaveBeenCalledWith({
			quantityDelta: -2,
			reasonCode: "DAMAGED",
			note: "Two damaged on arrival",
		});
	});

	it("previews the resulting on-hand quantity and warns when it would go negative", async () => {
		const user = userEvent.setup();
		renderDialog();

		await user.type(screen.getByLabelText("Quantity change"), "-10");

		expect(screen.getByText("New on hand:")).toBeInTheDocument();
		expect(screen.getByText("-2")).toBeInTheDocument();
		expect(screen.getByText(/would make stock negative/)).toBeInTheDocument();
	});

	it("shows the API error message from a failed mutation", () => {
		renderDialog({
			error: Object.assign(
				new Error("Adjustment would drop stock below the reserved quantity"),
				{ data: { code: "BAD_REQUEST" } },
			),
		});

		expect(screen.getByRole("alert")).toHaveTextContent(
			"Adjustment would drop stock below the reserved quantity",
		);
	});
});
