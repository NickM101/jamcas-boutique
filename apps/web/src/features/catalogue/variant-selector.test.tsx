import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { type SelectorVariant, VariantSelector } from "./variant-selector";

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

function renderSelector(overrides?: {
	size?: string;
	isCheckingAvailability?: boolean;
	onSizeChange?: (size: string) => void;
	onMeasurements?: () => void;
}) {
	const props = {
		variants,
		size: overrides?.size ?? "S",
		onSizeChange: overrides?.onSizeChange ?? vi.fn(),
		colour: "Emerald",
		onColourChange: vi.fn(),
		isCheckingAvailability: overrides?.isCheckingAvailability,
		onMeasurements: overrides?.onMeasurements,
	};
	const view = render(<VariantSelector {...props} />);
	return { ...view, props };
}

describe("VariantSelector", () => {
	it("shows stock for the selected variant", () => {
		renderSelector();

		expect(screen.getByRole("button", { name: "S" })).toHaveAttribute(
			"aria-pressed",
			"true",
		);
		expect(screen.getByRole("status")).toHaveTextContent("4 in stock.");
	});

	it("shows the out-of-stock state for another size", () => {
		renderSelector({ size: "M" });

		expect(screen.getByRole("status")).toHaveTextContent("Out of stock.");
	});

	it("shows a checking state instead of stale availability", () => {
		renderSelector({ isCheckingAvailability: true });

		expect(screen.getByRole("status")).toHaveTextContent(
			"Checking availability…",
		);
	});

	it("reports size changes to the parent", async () => {
		const user = userEvent.setup();
		const onSizeChange = vi.fn();
		renderSelector({ onSizeChange });

		await user.click(screen.getByRole("button", { name: "M" }));

		expect(onSizeChange).toHaveBeenCalledWith("M");
	});

	it("opens the measurements drawer from the size section", async () => {
		const user = userEvent.setup();
		const onMeasurements = vi.fn();
		renderSelector({ onMeasurements });

		await user.click(screen.getByRole("button", { name: "Measurements" }));

		expect(onMeasurements).toHaveBeenCalledOnce();
	});
});
