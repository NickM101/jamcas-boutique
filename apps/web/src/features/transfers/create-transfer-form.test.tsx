import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { CreateTransferForm } from "./create-transfer-form";
import type { SourceVariant } from "./types";

const hooks = vi.hoisted(() => ({
	useSourceUnits: vi.fn(),
}));

vi.mock("./use-transfers", () => hooks);

const serializedVariant: SourceVariant = {
	variantId: "var-1",
	sku: "JCB-DRESS-M-BLK",
	productName: "Chuka Wrap Dress",
	size: "M",
	colour: "Black",
	available: 2,
	trackingMode: "SERIALIZED",
};

const quantityVariant: SourceVariant = {
	variantId: "var-2",
	sku: "JCB-SHOES-38-TAN",
	productName: "Lane Sandals",
	size: "38",
	colour: "Tan",
	available: 5,
	trackingMode: "QUANTITY",
};

function queryStub<T>(data: T) {
	return {
		data,
		isPending: false,
		error: null as unknown,
		refetch: vi.fn(),
	};
}

beforeEach(() => {
	vi.clearAllMocks();
	hooks.useSourceUnits.mockReturnValue(
		queryStub({
			items: [
				{
					id: "unit-1",
					serial: "JCB-DRESS-M-BLK-000001",
					manufacturerCode: "MC-1",
				},
				{
					id: "unit-2",
					serial: "JCB-DRESS-M-BLK-000002",
					manufacturerCode: null,
				},
			],
			total: 2,
		}),
	);
});

function renderForm(onSubmit = vi.fn()) {
	render(
		<CreateTransferForm
			branches={[
				{ id: "b1", name: "Chuka Main" },
				{ id: "b2", name: "Chuka Lane" },
			]}
			fromBranchId="b1"
			toBranchId="b2"
			onFromBranchChange={vi.fn()}
			onToBranchChange={vi.fn()}
			sourceVariants={[serializedVariant, quantityVariant]}
			sourceLoading={false}
			sourceError={null}
			onSubmit={onSubmit}
			isPending={false}
			error={null}
		/>,
	);
	return { onSubmit };
}

describe("CreateTransferForm unit selection", () => {
	it("submits the selected units and derives the quantity for a serialized variant", async () => {
		const user = userEvent.setup();
		const { onSubmit } = renderForm();

		await user.selectOptions(
			screen.getByLabelText("Variant for line 1"),
			"var-1",
		);
		await user.click(
			screen.getByRole("checkbox", { name: /JCB-DRESS-M-BLK-000001/ }),
		);
		await user.click(
			screen.getByRole("checkbox", { name: /JCB-DRESS-M-BLK-000002/ }),
		);
		expect(screen.getByText("2 selected")).toBeInTheDocument();

		await user.click(screen.getByRole("button", { name: "Create transfer" }));

		expect(onSubmit).toHaveBeenCalledWith({
			fromBranchId: "b1",
			toBranchId: "b2",
			items: [
				{
					variantId: "var-1",
					quantity: 2,
					unitIds: ["unit-1", "unit-2"],
				},
			],
		});
	});

	it("requires at least one unit for a serialized line", async () => {
		const user = userEvent.setup();
		const { onSubmit } = renderForm();

		await user.selectOptions(
			screen.getByLabelText("Variant for line 1"),
			"var-1",
		);
		await user.click(screen.getByRole("button", { name: "Create transfer" }));

		expect(
			screen.getByText("Choose at least one unit for every serialized line."),
		).toBeInTheDocument();
		expect(onSubmit).not.toHaveBeenCalled();
	});

	it("keeps the numeric quantity for a quantity-tracked variant", async () => {
		const user = userEvent.setup();
		const { onSubmit } = renderForm();

		await user.selectOptions(
			screen.getByLabelText("Variant for line 1"),
			"var-2",
		);

		const quantity = screen.getByLabelText("Qty 1");
		await user.clear(quantity);
		await user.type(quantity, "3");
		await user.click(screen.getByRole("button", { name: "Create transfer" }));

		expect(onSubmit).toHaveBeenCalledWith({
			fromBranchId: "b1",
			toBranchId: "b2",
			items: [{ variantId: "var-2", quantity: 3 }],
		});
	});

	it("shows the unit loading state while the branch units load", async () => {
		const user = userEvent.setup();
		hooks.useSourceUnits.mockReturnValue({
			data: undefined,
			isPending: true,
			error: null,
			refetch: vi.fn(),
		});
		renderForm();

		await user.selectOptions(
			screen.getByLabelText("Variant for line 1"),
			"var-1",
		);

		expect(screen.getByText("Loading units…")).toBeInTheDocument();
	});
});
