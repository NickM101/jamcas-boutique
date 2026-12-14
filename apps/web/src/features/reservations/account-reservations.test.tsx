import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AccountReservations } from "./account-reservations";

const { useMyReservations, useCancelReservation, cancelMutate } = vi.hoisted(
	() => ({
		useMyReservations: vi.fn(),
		useCancelReservation: vi.fn(),
		cancelMutate: vi.fn(),
	}),
);

vi.mock("./use-reservations", () => ({
	useMyReservations,
	useCancelReservation,
}));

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

const activeReservation = {
	id: "r1",
	reference: "RSV-20261214-ABCD1234",
	status: "CONFIRMED" as const,
	expiresAt: null,
	priorityFeeStatus: "NONE" as const,
	priorityFeeMinor: 0,
	appointment: {
		startAt: new Date("2026-12-20T06:00:00.000Z"),
		endAt: new Date("2026-12-20T06:45:00.000Z"),
	},
	branch: { id: "b1", name: "Chuka Main" },
	items: [
		{
			id: "ri1",
			quantity: 1,
			sku: "JB-DR-001-S-EMR",
			size: "S",
			colour: "Emerald",
			productName: "Aurora Maxi Dress",
		},
	],
};

describe("AccountReservations", () => {
	beforeEach(() => {
		cancelMutate.mockReset();
		useCancelReservation.mockReturnValue({
			reset: vi.fn(),
			mutate: cancelMutate,
			error: null,
		});
	});

	it("shows a loading state", () => {
		useMyReservations.mockReturnValue({ isPending: true });

		render(<AccountReservations />);

		expect(screen.getByRole("status")).toHaveAttribute("aria-busy", "true");
	});

	it("shows an error state with a retry", async () => {
		const user = userEvent.setup();
		const refetch = vi.fn();
		useMyReservations.mockReturnValue({
			isPending: false,
			error: new Error("Database unavailable"),
			refetch,
		});

		render(<AccountReservations />);

		expect(
			screen.getByRole("heading", {
				name: "Could not load your reservations",
			}),
		).toBeInTheDocument();
		expect(screen.getByText("Database unavailable")).toBeInTheDocument();

		await user.click(screen.getByRole("button", { name: "Try again" }));
		expect(refetch).toHaveBeenCalledTimes(1);
	});

	it("shows the empty state when the customer has no reservations", () => {
		useMyReservations.mockReturnValue({
			isPending: false,
			error: null,
			data: [],
		});

		render(<AccountReservations />);

		expect(screen.getByText("No reservations yet")).toBeInTheDocument();
	});

	it("cancels a reservation after confirmation", async () => {
		const user = userEvent.setup();
		useMyReservations.mockReturnValue({
			isPending: false,
			error: null,
			data: [activeReservation],
		});

		render(<AccountReservations />);

		await user.click(
			screen.getByRole("button", {
				name: "Cancel reservation RSV-20261214-ABCD1234",
			}),
		);
		await user.click(
			screen.getByRole("button", {
				name: "Confirm cancellation of RSV-20261214-ABCD1234",
			}),
		);

		expect(cancelMutate).toHaveBeenCalledWith(
			{ reservationId: "r1" },
			expect.objectContaining({ onSettled: expect.any(Function) }),
		);
	});

	it("shows the priority fee amount and status on the reservation", () => {
		useMyReservations.mockReturnValue({
			isPending: false,
			error: null,
			data: [
				{
					...activeReservation,
					priorityFeeStatus: "PAID",
					priorityFeeMinor: 20000,
				},
			],
		});

		render(<AccountReservations />);

		expect(screen.getByText("KES 200")).toBeInTheDocument();
		expect(screen.getByText("Paid")).toBeInTheDocument();
	});
});
