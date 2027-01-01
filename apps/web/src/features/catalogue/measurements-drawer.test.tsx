import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import {
	formatMeasurementRange,
	MeasurementsDrawer,
} from "./measurements-drawer";

describe("formatMeasurementRange", () => {
	it("keeps centimetres as given", () => {
		expect(formatMeasurementRange([82, 86], "cm")).toBe("82–86");
	});

	it("converts centimetres to inches", () => {
		expect(formatMeasurementRange([82, 86], "in")).toBe("32.3–33.9");
	});
});

describe("MeasurementsDrawer", () => {
	it("shows the body guide in cm and converts it to inches", async () => {
		const user = userEvent.setup();
		render(<MeasurementsDrawer open onClose={vi.fn()} selectedSize="M" />);

		expect(
			screen.getByRole("dialog", { name: "Measurements" }),
		).toBeInTheDocument();
		expect(screen.getByText("82–86")).toBeInTheDocument();
		expect(screen.getByRole("columnheader", { name: "M" })).toHaveAttribute(
			"aria-current",
			"true",
		);

		await user.click(screen.getByRole("button", { name: "in" }));

		expect(screen.getByText("32.3–33.9")).toBeInTheDocument();
		expect(screen.queryByText("82–86")).toBeNull();
	});

	it("closes on Escape", async () => {
		const user = userEvent.setup();
		const onClose = vi.fn();
		render(<MeasurementsDrawer open onClose={onClose} />);

		await user.keyboard("{Escape}");

		expect(onClose).toHaveBeenCalledOnce();
	});

	it("renders nothing while closed", () => {
		render(<MeasurementsDrawer open={false} onClose={vi.fn()} />);

		expect(screen.queryByRole("dialog")).toBeNull();
	});
});
