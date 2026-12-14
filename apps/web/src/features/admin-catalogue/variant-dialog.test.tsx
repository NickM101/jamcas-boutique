import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { variantFixture } from "./test-fixtures";
import { VariantDialog } from "./variant-dialog";

function renderDialog(
	overrides: Partial<React.ComponentProps<typeof VariantDialog>> = {},
) {
	const onSubmit = vi.fn();
	const onClose = vi.fn();
	render(
		<VariantDialog
			open
			variant={null}
			onClose={onClose}
			onSubmit={onSubmit}
			isPending={false}
			error={null}
			{...overrides}
		/>,
	);
	return { onSubmit, onClose };
}

describe("VariantDialog", () => {
	it("renders the add form with labelled fields", () => {
		renderDialog();

		expect(
			screen.getByRole("dialog", { name: "Add variant" }),
		).toBeInTheDocument();
		expect(screen.getByLabelText("SKU")).toBeInTheDocument();
		expect(screen.getByLabelText("Size")).toBeInTheDocument();
		expect(screen.getByLabelText("Colour")).toBeInTheDocument();
		expect(screen.getByLabelText("Price override (KES)")).toBeInTheDocument();
		expect(screen.getByLabelText("Cost (KES)")).toBeInTheDocument();
	});

	it("requires a SKU", async () => {
		const user = userEvent.setup();
		const { onSubmit } = renderDialog();

		await user.click(screen.getByRole("button", { name: "Add variant" }));

		expect(screen.getByText("Enter the SKU.")).toBeInTheDocument();
		expect(onSubmit).not.toHaveBeenCalled();
	});

	it("parses an optional price override and cost from KES to minor units", async () => {
		const user = userEvent.setup();
		const { onSubmit } = renderDialog();

		await user.type(screen.getByLabelText("SKU"), "JC-DR-001-M-BLK");
		await user.type(screen.getByLabelText("Size"), "M");
		await user.type(screen.getByLabelText("Colour"), "Black");
		await user.type(screen.getByLabelText("Price override (KES)"), "9,000");
		await user.type(screen.getByLabelText("Cost (KES)"), "4000.50");
		await user.click(screen.getByRole("button", { name: "Add variant" }));

		expect(onSubmit).toHaveBeenCalledWith({
			sku: "JC-DR-001-M-BLK",
			size: "M",
			colour: "Black",
			priceOverrideMinor: 900_000,
			costMinor: 400_050,
		});
	});

	it("leaves empty optional money fields as null", async () => {
		const user = userEvent.setup();
		const { onSubmit } = renderDialog();

		await user.type(screen.getByLabelText("SKU"), "JC-DR-001-OS");
		await user.click(screen.getByRole("button", { name: "Add variant" }));

		expect(onSubmit).toHaveBeenCalledWith({
			sku: "JC-DR-001-OS",
			size: null,
			colour: null,
			priceOverrideMinor: null,
			costMinor: null,
		});
	});

	it("rejects a money value with more than two decimals", async () => {
		const user = userEvent.setup();
		const { onSubmit } = renderDialog();

		await user.type(screen.getByLabelText("SKU"), "JC-DR-001-OS");
		await user.type(screen.getByLabelText("Cost (KES)"), "10.999");
		await user.click(screen.getByRole("button", { name: "Add variant" }));

		expect(
			screen.getByText("Enter a KES amount like 8,500 or 8500.50."),
		).toBeInTheDocument();
		expect(onSubmit).not.toHaveBeenCalled();
	});

	it("prefills an existing variant for editing", () => {
		renderDialog({ variant: variantFixture });

		expect(
			screen.getByRole("dialog", { name: "Edit variant" }),
		).toBeInTheDocument();
		expect(screen.getByLabelText("SKU")).toHaveValue("JC-DR-001-M-BLK");
		expect(screen.getByLabelText("Size")).toHaveValue("M");
		expect(screen.getByLabelText("Cost (KES)")).toHaveValue("4000");
	});

	it("shows an API conflict inline on the SKU field", () => {
		renderDialog({
			error: Object.assign(new Error("SKU already exists"), {
				data: { code: "CONFLICT" },
			}),
		});

		expect(
			screen.getByText("That SKU is already used by another variant."),
		).toBeInTheDocument();
		expect(screen.getByRole("alert")).toHaveTextContent("SKU already exists");
	});
});
