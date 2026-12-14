import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { ReceiveUnitsDialog } from "./receive-units-dialog";

function renderDialog(
	overrides: Partial<React.ComponentProps<typeof ReceiveUnitsDialog>> = {},
) {
	const onSubmit = vi.fn();
	const onClose = vi.fn();
	render(
		<ReceiveUnitsDialog
			open
			variant={{ id: "var-1", sku: "JCB-DRESS-M-BLK" }}
			branches={[
				{ id: "b1", name: "Chuka Main" },
				{ id: "b2", name: "Chuka Lane" },
			]}
			onClose={onClose}
			onSubmit={onSubmit}
			isPending={false}
			error={null}
			{...overrides}
		/>,
	);
	return { onSubmit, onClose };
}

describe("ReceiveUnitsDialog", () => {
	it("submits the quantity with generated serials by default", async () => {
		const user = userEvent.setup();
		const { onSubmit } = renderDialog();

		await user.clear(screen.getByLabelText("Quantity received"));
		await user.type(screen.getByLabelText("Quantity received"), "2");
		await user.type(screen.getByLabelText("External reference"), "DELIVERY-42");
		await user.click(screen.getByRole("button", { name: "Receive units" }));

		expect(onSubmit).toHaveBeenCalledWith({
			branchId: "b1",
			quantity: 2,
			reference: "DELIVERY-42",
		});
	});

	it("requires a reference and a positive quantity", async () => {
		const user = userEvent.setup();
		const { onSubmit } = renderDialog();

		await user.clear(screen.getByLabelText("Quantity received"));
		await user.type(screen.getByLabelText("Quantity received"), "0");
		await user.click(screen.getByRole("button", { name: "Receive units" }));

		expect(
			screen.getByText("Enter a positive whole number."),
		).toBeInTheDocument();
		expect(
			screen.getByText("An external reference is required."),
		).toBeInTheDocument();
		expect(onSubmit).not.toHaveBeenCalled();
	});

	it("submits explicit serials and manufacturer codes", async () => {
		const user = userEvent.setup();
		const { onSubmit } = renderDialog();

		await user.clear(screen.getByLabelText("Quantity received"));
		await user.type(screen.getByLabelText("Quantity received"), "2");
		await user.type(screen.getByLabelText("External reference"), "DELIVERY-42");
		await user.click(screen.getByLabelText("Enter serials myself"));
		await user.type(
			screen.getByLabelText("Serials (one per line)"),
			"JCB-DRESS-M-BLK-000010{enter}JCB-DRESS-M-BLK-000011",
		);
		await user.type(
			screen.getByLabelText("Manufacturer codes (optional, one per line)"),
			"MC-10{enter}MC-11",
		);
		await user.click(screen.getByRole("button", { name: "Receive units" }));

		expect(onSubmit).toHaveBeenCalledWith({
			branchId: "b1",
			quantity: 2,
			reference: "DELIVERY-42",
			serials: ["JCB-DRESS-M-BLK-000010", "JCB-DRESS-M-BLK-000011"],
			manufacturerCodes: ["MC-10", "MC-11"],
		});
	});

	it("rejects a serial count that does not match the quantity", async () => {
		const user = userEvent.setup();
		const { onSubmit } = renderDialog();

		await user.clear(screen.getByLabelText("Quantity received"));
		await user.type(screen.getByLabelText("Quantity received"), "2");
		await user.type(screen.getByLabelText("External reference"), "DELIVERY-42");
		await user.click(screen.getByLabelText("Enter serials myself"));
		await user.type(
			screen.getByLabelText("Serials (one per line)"),
			"JCB-DRESS-M-BLK-000010",
		);
		await user.click(screen.getByRole("button", { name: "Receive units" }));

		expect(
			screen.getByText("Enter exactly 2 serial(s), one per line."),
		).toBeInTheDocument();
		expect(onSubmit).not.toHaveBeenCalled();
	});

	it("shows a server error from the API", () => {
		renderDialog({
			error: new Error("Serial JCB-DRESS-M-BLK-000001 already exists"),
		});

		expect(screen.getByRole("alert")).toHaveTextContent(
			"Serial JCB-DRESS-M-BLK-000001 already exists",
		);
	});
});
