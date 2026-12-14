import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import {
	type SelectorBranch,
	type SelectorVariant,
	VariantBranchSelector,
} from "./variant-branch-selector";

const variants: SelectorVariant[] = [
	{
		id: "v1",
		size: "S",
		colour: "Emerald",
		active: true,
		availability: { available: 4 },
	},
	{
		id: "v2",
		size: "M",
		colour: "Emerald",
		active: true,
		availability: { available: 0 },
	},
];

const branches: SelectorBranch[] = [
	{ id: "b1", name: "Main Branch" },
	{ id: "b2", name: "Annex Branch" },
];

function renderSelector(overrides?: {
	size?: string;
	branchId?: string;
	isCheckingAvailability?: boolean;
	onSizeChange?: (size: string) => void;
	onBranchChange?: (branchId: string) => void;
}) {
	const props = {
		variants,
		branches,
		branchId: overrides?.branchId ?? "b1",
		onBranchChange: overrides?.onBranchChange ?? vi.fn(),
		size: overrides?.size ?? "S",
		onSizeChange: overrides?.onSizeChange ?? vi.fn(),
		colour: "Emerald",
		onColourChange: vi.fn(),
		isCheckingAvailability: overrides?.isCheckingAvailability,
	};
	const view = render(<VariantBranchSelector {...props} />);
	return { ...view, props };
}

describe("VariantBranchSelector", () => {
	it("shows live availability for the selected variant and branch", () => {
		renderSelector();

		expect(screen.getByRole("button", { name: "S" })).toHaveAttribute(
			"aria-pressed",
			"true",
		);
		expect(screen.getByRole("status")).toHaveTextContent(
			"4 available at Main Branch",
		);
	});

	it("updates availability when another size is selected", () => {
		renderSelector({ size: "M" });

		expect(screen.getByRole("status")).toHaveTextContent(
			"Out of stock at Main Branch",
		);
	});

	it("updates availability when another branch is selected", () => {
		renderSelector({ branchId: "b2" });

		expect(screen.getByRole("status")).toHaveTextContent(
			"4 available at Annex Branch",
		);
	});

	it("asks for a branch when none is selected", () => {
		renderSelector({ branchId: "" });

		expect(screen.getByRole("status")).toHaveTextContent(
			"Choose a branch to see availability.",
		);
	});

	it("shows a checking state instead of stale availability", () => {
		renderSelector({ isCheckingAvailability: true });

		expect(screen.getByRole("status")).toHaveTextContent(
			"Checking availability…",
		);
	});

	it("reports size and branch changes to the parent", async () => {
		const user = userEvent.setup();
		const onSizeChange = vi.fn();
		const onBranchChange = vi.fn();
		renderSelector({ onSizeChange, onBranchChange });

		await user.click(screen.getByRole("button", { name: "M" }));
		await user.selectOptions(
			screen.getByRole("combobox", { name: "Branch" }),
			"b2",
		);

		expect(onSizeChange).toHaveBeenCalledWith("M");
		expect(onBranchChange).toHaveBeenCalledWith("b2");
	});
});
