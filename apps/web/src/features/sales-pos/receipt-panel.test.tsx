import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ReceiptPanel } from "./receipt-panel";
import { makeSale } from "./test-fixtures";

function renderReceipt(
	overrides: Partial<React.ComponentProps<typeof ReceiptPanel>> = {},
) {
	render(
		<ReceiptPanel
			sale={makeSale()}
			onClose={vi.fn()}
			onRecordPayment={vi.fn()}
			onCancelSale={vi.fn()}
			paymentPending={false}
			paymentError={null}
			cancelPending={false}
			cancelError={null}
			notice={null}
			{...overrides}
		/>,
	);
}

describe("ReceiptPanel", () => {
	it("renders the sold unit serials on the receipt", () => {
		renderReceipt();

		expect(
			screen.getByText("Units: JCB-DRESS-M-BLK-000001, JCB-DRESS-M-BLK-000002"),
		).toBeInTheDocument();
	});

	it("marks a returned unit on the receipt", () => {
		const sale = makeSale();
		sale.items[0].units = [
			{
				id: "unit-1",
				serial: "JCB-DRESS-M-BLK-000001",
				status: "IN_STOCK",
				releasedAt: "2026-12-14T10:00:00.000Z",
			},
		];
		renderReceipt({ sale });

		expect(
			screen.getByText("Units: JCB-DRESS-M-BLK-000001 (returned)"),
		).toBeInTheDocument();
	});
});
