import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { InventoryTable } from "./inventory-table";
import type { InventoryRow } from "./types";

function makeRow(overrides: Partial<InventoryRow> = {}): InventoryRow {
	return {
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
		...overrides,
	};
}

describe("InventoryTable", () => {
	it("renders the columns and formats quantity, variant and date cells", () => {
		render(
			<InventoryTable
				rows={[makeRow()]}
				branchName="Chuka Main"
				onAdjust={() => {}}
				onReceive={() => {}}
			/>,
		);

		for (const header of [
			"SKU",
			"Product",
			"Size / colour",
			"On hand",
			"Reserved",
			"Available",
			"Reorder",
			"Updated",
		]) {
			expect(
				screen.getByRole("columnheader", { name: header }),
			).toBeInTheDocument();
		}

		const row = screen.getByRole("row", { name: /JCB-DRESS-M-BLK/ });
		expect(within(row).getByText("Chuka Wrap Dress")).toBeInTheDocument();
		expect(within(row).getByText("JC-100")).toBeInTheDocument();
		expect(within(row).getByText("M · Black")).toBeInTheDocument();
		expect(within(row).getByText("8")).toBeInTheDocument();
		expect(within(row).getByText("2")).toBeInTheDocument();
		expect(within(row).getByText("6")).toBeInTheDocument();
		expect(within(row).getByText("3")).toBeInTheDocument();
		// The ISO timestamp is formatted for humans, not printed raw.
		expect(within(row).queryByText("2026-12-14T09:30:00.000Z")).toBeNull();
		expect(within(row).getByText(/2026/)).toBeInTheDocument();
	});

	it("flags a row as low stock when available is at or below the reorder level", () => {
		render(
			<InventoryTable
				rows={[makeRow({ available: 3, reorderLevel: 3 })]}
				onAdjust={() => {}}
				onReceive={() => {}}
			/>,
		);

		const row = screen.getByRole("row", { name: /JCB-DRESS-M-BLK/ });
		expect(within(row).getByText("Low")).toBeInTheDocument();
	});

	it("does not flag healthy stock", () => {
		render(
			<InventoryTable
				rows={[makeRow({ available: 10, reorderLevel: 2 })]}
				onAdjust={() => {}}
				onReceive={() => {}}
			/>,
		);

		expect(screen.queryByText("Low")).toBeNull();
	});

	it("falls back to 'One size' when the variant has no size", () => {
		render(
			<InventoryTable
				rows={[makeRow({ size: null, colour: null })]}
				onAdjust={() => {}}
				onReceive={() => {}}
			/>,
		);

		expect(screen.getByText("One size")).toBeInTheDocument();
	});

	it("passes the selected row to the adjust and receive handlers", async () => {
		const user = userEvent.setup();
		const onAdjust = vi.fn();
		const onReceive = vi.fn();
		const row = makeRow();

		render(
			<InventoryTable rows={[row]} onAdjust={onAdjust} onReceive={onReceive} />,
		);

		await user.click(
			screen.getByRole("button", {
				name: "Adjust stock for JCB-DRESS-M-BLK",
			}),
		);
		expect(onAdjust).toHaveBeenCalledWith(row);

		await user.click(
			screen.getByRole("button", {
				name: "Receive stock for JCB-DRESS-M-BLK",
			}),
		);
		expect(onReceive).toHaveBeenCalledWith(row);
	});

	it("shows an empty state when there are no rows", () => {
		render(
			<InventoryTable rows={[]} onAdjust={() => {}} onReceive={() => {}} />,
		);

		expect(screen.getByText("No inventory rows")).toBeInTheDocument();
		expect(screen.queryByRole("table")).toBeNull();
	});
});
