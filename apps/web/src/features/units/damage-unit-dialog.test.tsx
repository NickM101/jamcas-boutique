import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { DamageUnitDialog } from "./damage-unit-dialog";

function renderDialog(
	overrides: Partial<React.ComponentProps<typeof DamageUnitDialog>> = {},
) {
	const onSubmit = vi.fn();
	render(
		<DamageUnitDialog
			open
			unit={{ serial: "JCB-DRESS-M-BLK-000001", sku: "JCB-DRESS-M-BLK" }}
			onClose={vi.fn()}
			onSubmit={onSubmit}
			isPending={false}
			error={null}
			{...overrides}
		/>,
	);
	return { onSubmit };
}

describe("DamageUnitDialog", () => {
	it("requires a reason before writing a unit off", async () => {
		const user = userEvent.setup();
		const { onSubmit } = renderDialog();

		await user.click(screen.getByRole("button", { name: "Mark damaged" }));

		expect(
			screen.getByText("Enter a reason for marking this unit damaged."),
		).toBeInTheDocument();
		expect(onSubmit).not.toHaveBeenCalled();
	});

	it("treats a whitespace-only reason as empty", async () => {
		const user = userEvent.setup();
		const { onSubmit } = renderDialog();

		await user.type(screen.getByLabelText("Reason"), "   ");
		await user.click(screen.getByRole("button", { name: "Mark damaged" }));

		expect(onSubmit).not.toHaveBeenCalled();
	});

	it("submits the trimmed reason", async () => {
		const user = userEvent.setup();
		const { onSubmit } = renderDialog();

		await user.type(screen.getByLabelText("Reason"), "  Torn seam  ");
		await user.click(screen.getByRole("button", { name: "Mark damaged" }));

		expect(onSubmit).toHaveBeenCalledWith("Torn seam");
	});

	it("shows the server error when the unit cannot be damaged", () => {
		renderDialog({
			error: new Error("Only in-stock units can be damaged (status SOLD)"),
		});

		expect(screen.getByRole("alert")).toHaveTextContent(
			"Only in-stock units can be damaged (status SOLD)",
		);
	});
});
