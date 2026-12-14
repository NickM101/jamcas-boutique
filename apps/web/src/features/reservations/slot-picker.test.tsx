import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { SlotPicker } from "./slot-picker";
import type { ReservationAvailability } from "./types";

const now = new Date("2026-12-15T06:30:00.000Z");

function makeAvailability(
	overrides: Partial<ReservationAvailability> = {},
): ReservationAvailability {
	return {
		branchId: "b1",
		date: "2026-12-15",
		timezone: "Africa/Nairobi",
		capacity: 2,
		priorityFeeMinor: 0,
		closed: false,
		slots: [
			{
				startAt: "2026-12-15T06:00:00.000Z",
				endAt: "2026-12-15T06:45:00.000Z",
				remaining: 2,
			},
			{
				startAt: "2026-12-15T06:45:00.000Z",
				endAt: "2026-12-15T07:30:00.000Z",
				remaining: 0,
			},
			{
				startAt: "2026-12-15T07:30:00.000Z",
				endAt: "2026-12-15T08:15:00.000Z",
				remaining: 1,
			},
		],
		...overrides,
	};
}

function renderPicker(
	availability: ReservationAvailability | undefined,
	onSelect = vi.fn(),
) {
	render(
		<SlotPicker
			availability={availability}
			selectedStartAt={undefined}
			onSelect={onSelect}
			now={now}
		/>,
	);
	return { onSelect };
}

describe("SlotPicker", () => {
	it("disables full and past slots and explains why in text", () => {
		renderPicker(makeAvailability());

		expect(screen.getByRole("radio", { name: /09:00/ })).toBeDisabled();
		expect(screen.getByRole("radio", { name: /09:45/ })).toBeDisabled();
		expect(screen.getByRole("radio", { name: /10:30/ })).toBeEnabled();

		expect(screen.getByText("Past")).toBeInTheDocument();
		expect(screen.getByText("Full")).toBeInTheDocument();
		expect(screen.getByText("1 left")).toBeInTheDocument();
		expect(
			screen.getByText(/Full or past times can’t be selected/),
		).toBeInTheDocument();
	});

	it("reports the selected slot as an ISO instant", async () => {
		const user = userEvent.setup();
		const { onSelect } = renderPicker(makeAvailability());

		await user.click(screen.getByRole("radio", { name: /10:30/ }));

		expect(onSelect).toHaveBeenCalledWith("2026-12-15T07:30:00.000Z");
	});

	it("explains a closed day", () => {
		renderPicker(makeAvailability({ closed: true, slots: [] }));

		expect(
			screen.getByText(/branch is closed on this date/i),
		).toBeInTheDocument();
	});

	it("explains when no slots are left", () => {
		renderPicker(makeAvailability({ slots: [] }));

		expect(
			screen.getByText(/No fitting times are left on this date/i),
		).toBeInTheDocument();
	});
});
