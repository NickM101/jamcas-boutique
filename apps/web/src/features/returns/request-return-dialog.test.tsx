import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { RequestReturnDialog } from "./request-return-dialog";
import { makeSaleForReturn } from "./test-fixtures";

const hooks = vi.hoisted(() => ({
	useRequestReturn: vi.fn(),
	useSaleReturnedQuantities: vi.fn(),
}));

vi.mock("./use-returns", () => hooks);

vi.mock("next/link", () => ({
	default: ({
		href,
		children,
		...props
	}: { href: unknown; children: ReactNode } & Record<string, unknown>) => (
		<a href={typeof href === "string" ? href : "#"} {...props}>
			{children}
		</a>
	),
}));

function mutationStub() {
	return {
		mutate: vi.fn(),
		error: null as unknown,
		isPending: false,
		data: undefined as unknown,
		reset: vi.fn(),
	};
}

let requestReturn: ReturnType<typeof mutationStub>;

beforeEach(() => {
	vi.clearAllMocks();
	requestReturn = mutationStub();
	hooks.useRequestReturn.mockReturnValue(requestReturn);
	hooks.useSaleReturnedQuantities.mockReturnValue({
		returnedBySaleItemId: new Map<string, number>(),
		isPending: false,
	});
});

function renderDialog() {
	return render(
		<RequestReturnDialog sale={makeSaleForReturn()} onClose={vi.fn()} />,
	);
}

async function selectDress(user: ReturnType<typeof userEvent.setup>) {
	await user.click(
		screen.getByRole("checkbox", {
			name: "Return Chuka Wrap Dress · JCB-DRESS-M-BLK",
		}),
	);
}

describe("RequestReturnDialog", () => {
	it("requires at least one item and a reason", async () => {
		const user = userEvent.setup();
		renderDialog();

		await user.click(screen.getByRole("button", { name: "Request return" }));

		expect(
			screen.getByText("Choose at least one item to return."),
		).toBeInTheDocument();
		expect(
			screen.getByText("Enter a reason for the return."),
		).toBeInTheDocument();
		expect(requestReturn.mutate).not.toHaveBeenCalled();
	});

	it("caps the quantity at the remaining amount", async () => {
		const user = userEvent.setup();
		renderDialog();
		await selectDress(user);

		const quantity = screen.getByLabelText("Quantity for JCB-DRESS-M-BLK");
		await user.clear(quantity);
		await user.type(quantity, "3");
		await user.type(screen.getByLabelText("Reason for return"), "Too small");
		await user.click(screen.getByRole("button", { name: "Request return" }));

		expect(
			screen.getByText("Enter a quantity between 1 and 2."),
		).toBeInTheDocument();
		expect(requestReturn.mutate).not.toHaveBeenCalled();
	});

	it("forces restock off for damaged items", async () => {
		const user = userEvent.setup();
		renderDialog();
		await selectDress(user);

		const restock = screen.getByRole("checkbox", {
			name: "Restock JCB-DRESS-M-BLK",
		});
		expect(restock).toBeChecked();

		await user.selectOptions(
			screen.getByLabelText("Condition for JCB-DRESS-M-BLK"),
			"DAMAGED",
		);

		expect(restock).not.toBeChecked();
		expect(restock).toHaveAttribute("aria-disabled", "true");
	});

	it("submits the selected lines with condition and restock", async () => {
		const user = userEvent.setup();
		renderDialog();
		await selectDress(user);

		const quantity = screen.getByLabelText("Quantity for JCB-DRESS-M-BLK");
		await user.clear(quantity);
		await user.type(quantity, "2");
		await user.selectOptions(
			screen.getByLabelText("Condition for JCB-DRESS-M-BLK"),
			"DAMAGED",
		);
		await user.type(
			screen.getByLabelText("Reason for return"),
			"The fabric is torn",
		);
		await user.click(screen.getByRole("button", { name: "Request return" }));

		expect(requestReturn.mutate).toHaveBeenCalledWith({
			saleId: "sale-1",
			items: [
				{
					saleItemId: "si-1",
					quantity: 2,
					condition: "DAMAGED",
					restock: false,
				},
			],
			reason: "The fabric is torn",
		});
	});

	it("shows the sold units for a serialized line", () => {
		renderDialog();

		expect(
			screen.getByText("JCB-DRESS-M-BLK-000001 · sold"),
		).toBeInTheDocument();
		expect(
			screen.getByText("JCB-DRESS-M-BLK-000002 · sold"),
		).toBeInTheDocument();
	});

	it("excludes lines that have already been returned", async () => {
		hooks.useSaleReturnedQuantities.mockReturnValue({
			returnedBySaleItemId: new Map([["si-1", 2]]),
			isPending: false,
		});
		renderDialog();

		expect(screen.getByText("Already returned.")).toBeInTheDocument();
		expect(
			screen.getByRole("checkbox", {
				name: "Return Chuka Wrap Dress · JCB-DRESS-M-BLK",
			}),
		).toHaveAttribute("aria-disabled", "true");
	});
});
