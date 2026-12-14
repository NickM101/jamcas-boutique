import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { ReservationList } from "./reservation-list";
import { makeReservation } from "./test-fixtures";

describe("ReservationList", () => {
	it("renders reference, customer, appointment, item count, status and expiry", () => {
		render(
			<ReservationList
				reservations={[makeReservation()]}
				onSelect={() => {}}
			/>,
		);

		expect(screen.getByText("RSV-20261214-ABCD1234")).toBeInTheDocument();
		expect(screen.getByText("Wanjiku Kamau")).toBeInTheDocument();
		expect(screen.getByText("+254700000001")).toBeInTheDocument();
		expect(screen.getByText("Chuka Main")).toBeInTheDocument();
		expect(screen.getByText("3 items")).toBeInTheDocument();
		expect(screen.getByText("Confirmed")).toBeInTheDocument();
		// Expiry is formatted for humans, not printed as a raw timestamp.
		expect(screen.getByText(/^Expires /)).toBeInTheDocument();
		expect(screen.queryByText(/2030-12-14T12:00:00/)).toBeNull();
	});

	it("renders the status badge for each lifecycle state", () => {
		render(
			<ReservationList
				reservations={[
					makeReservation({ id: "a", reference: "RSV-A", status: "PENDING" }),
					makeReservation({ id: "b", reference: "RSV-B", status: "READY" }),
					makeReservation({ id: "c", reference: "RSV-C", status: "NO_SHOW" }),
				]}
				onSelect={() => {}}
			/>,
		);

		expect(screen.getByText("Pending")).toBeInTheDocument();
		expect(screen.getByText("Ready")).toBeInTheDocument();
		expect(screen.getByText("No-show")).toBeInTheDocument();
	});

	it("marks a past hold as expired for an active reservation", () => {
		render(
			<ReservationList
				reservations={[
					makeReservation({
						status: "CONFIRMED",
						expiresAt: "2020-01-01T00:00:00.000Z",
					}),
				]}
				onSelect={() => {}}
			/>,
		);

		expect(screen.getByText(/^Expired /)).toBeInTheDocument();
	});

	it("shows 'No hold expiry' when the reservation has no expiry", () => {
		render(
			<ReservationList
				reservations={[makeReservation({ expiresAt: null })]}
				onSelect={() => {}}
			/>,
		);

		expect(screen.getByText("No hold expiry")).toBeInTheDocument();
	});

	it("passes the selected reservation to onSelect", async () => {
		const user = userEvent.setup();
		const onSelect = vi.fn();
		const reservation = makeReservation();

		render(
			<ReservationList reservations={[reservation]} onSelect={onSelect} />,
		);

		await user.click(
			screen.getByRole("button", {
				name: "View reservation RSV-20261214-ABCD1234",
			}),
		);

		expect(onSelect).toHaveBeenCalledWith(reservation);
	});

	it("shows an empty state when nothing matches", () => {
		render(<ReservationList reservations={[]} onSelect={() => {}} />);

		expect(screen.getByText("No reservations found")).toBeInTheDocument();
	});
});
