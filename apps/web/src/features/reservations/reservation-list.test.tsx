import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

import { ReservationList } from "./reservation-list";
import type { ReservationStatus, ReservationSummary } from "./types";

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

function makeReservation(
	overrides: Partial<ReservationSummary> = {},
): ReservationSummary {
	return {
		id: "r1",
		reference: "RSV-20261214-ABCD1234",
		status: "CONFIRMED",
		expiresAt: null,
		appointment: {
			startAt: new Date("2026-12-20T06:00:00.000Z"),
			endAt: new Date("2026-12-20T06:45:00.000Z"),
		},
		branch: { id: "b1", name: "Chuka Main" },
		items: [
			{
				id: "ri1",
				quantity: 2,
				sku: "JB-DR-001-S-EMR",
				size: "S",
				colour: "Emerald",
				productName: "Aurora Maxi Dress",
			},
		],
		...overrides,
	};
}

function renderList(reservations: ReservationSummary[], onCancel = vi.fn()) {
	render(<ReservationList reservations={reservations} onCancel={onCancel} />);
	return { onCancel };
}

describe("ReservationList", () => {
	it.each<[ReservationStatus, string]>([
		["PENDING", "Pending"],
		["CONFIRMED", "Confirmed"],
		["READY", "Ready"],
		["COMPLETED", "Completed"],
		["CANCELLED", "Cancelled"],
		["EXPIRED", "Expired"],
		["NO_SHOW", "No-show"],
	])("shows the %s status", (status, label) => {
		renderList([makeReservation({ status })]);

		expect(screen.getByText(label)).toBeInTheDocument();
	});

	it("shows the reference, branch, appointment and items", () => {
		renderList([makeReservation()]);

		expect(screen.getByText("RSV-20261214-ABCD1234")).toBeInTheDocument();
		expect(screen.getByText("Chuka Main")).toBeInTheDocument();
		expect(screen.getByText(/Fitting:/)).toBeInTheDocument();
		expect(screen.getByText("Aurora Maxi Dress")).toBeInTheDocument();
		expect(screen.getByText(/Qty 2/)).toBeInTheDocument();
	});

	it("confirms before cancelling an active reservation", async () => {
		const user = userEvent.setup();
		const { onCancel } = renderList([makeReservation()]);

		await user.click(
			screen.getByRole("button", {
				name: "Cancel reservation RSV-20261214-ABCD1234",
			}),
		);

		expect(
			screen.getByText(/items held for you will be released/),
		).toBeInTheDocument();

		await user.click(
			screen.getByRole("button", {
				name: "Confirm cancellation of RSV-20261214-ABCD1234",
			}),
		);

		expect(onCancel).toHaveBeenCalledWith("r1");
		expect(onCancel).toHaveBeenCalledTimes(1);
	});

	it("does not offer cancellation for a completed reservation", () => {
		renderList([makeReservation({ status: "COMPLETED" })]);

		expect(
			screen.queryByRole("button", { name: /Cancel reservation/ }),
		).toBeNull();
	});

	it("shows an empty state when there are no reservations", () => {
		renderList([]);

		expect(screen.getByText("No reservations yet")).toBeInTheDocument();
	});
});
