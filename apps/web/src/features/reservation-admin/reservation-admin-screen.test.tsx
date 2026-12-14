import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ReservationAdminScreen } from "./reservation-admin-screen";
import { makeReservation } from "./test-fixtures";

const hooks = vi.hoisted(() => ({
	useBranches: vi.fn(),
	useReservations: vi.fn(),
	useReservationDetail: vi.fn(),
	useMarkReady: vi.fn(),
	useCompleteReservation: vi.fn(),
	useMarkNoShow: vi.fn(),
	useOverrideStatus: vi.fn(),
}));

vi.mock("./use-reservations", () => hooks);

function mutationStub() {
	return {
		mutate: vi.fn(),
		reset: vi.fn(),
		error: null,
		isPending: false,
	};
}

const bookings = [
	makeReservation({
		id: "rsv-pending",
		reference: "RSV-PENDING",
		status: "PENDING",
		appointment: {
			id: "apt-p",
			branchId: "b1",
			startAt: "2026-12-14T10:00:00",
			endAt: "2026-12-14T10:45:00",
			status: "SCHEDULED",
		},
	}),
	makeReservation({
		id: "rsv-ready",
		reference: "RSV-READY",
		status: "READY",
		branch: { id: "b2", name: "Chuka Lane" },
		appointment: {
			id: "apt-r",
			branchId: "b2",
			startAt: "2026-12-15T11:00:00",
			endAt: "2026-12-15T11:45:00",
			status: "SCHEDULED",
		},
	}),
];

beforeEach(() => {
	hooks.useBranches.mockReturnValue({
		data: [
			{ id: "b1", name: "Chuka Main" },
			{ id: "b2", name: "Chuka Lane" },
		],
		isPending: false,
		error: null,
		refetch: vi.fn(),
	});
	hooks.useReservations.mockImplementation(
		(filters: { branchId: string | null; status: string; date?: string }) => ({
			data: bookings.filter(
				(booking) =>
					(filters.status === "ALL" || booking.status === filters.status) &&
					(filters.branchId === null ||
						booking.branch.id === filters.branchId) &&
					(!filters.date ||
						String(booking.appointment.startAt).slice(0, 10) === filters.date),
			),
			isPending: false,
			error: null,
			refetch: vi.fn(),
		}),
	);
	hooks.useReservationDetail.mockReturnValue({
		data: undefined,
		isPending: false,
		error: null,
		refetch: vi.fn(),
	});
	hooks.useMarkReady.mockReturnValue(mutationStub());
	hooks.useCompleteReservation.mockReturnValue(mutationStub());
	hooks.useMarkNoShow.mockReturnValue(mutationStub());
	hooks.useOverrideStatus.mockReturnValue(mutationStub());
});

describe("ReservationAdminScreen", () => {
	it("renders reservations with their status badges", () => {
		render(<ReservationAdminScreen />);

		expect(screen.getByText("RSV-PENDING")).toBeInTheDocument();
		expect(screen.getByText("RSV-READY")).toBeInTheDocument();
		expect(
			within(screen.getByRole("article", { name: "RSV-PENDING" })).getByText(
				"Pending",
			),
		).toBeInTheDocument();
		expect(
			within(screen.getByRole("article", { name: "RSV-READY" })).getByText(
				"Ready",
			),
		).toBeInTheDocument();
		expect(screen.getByText("2 loaded reservations")).toBeInTheDocument();
	});

	it("filters by status through the staff list query", async () => {
		const user = userEvent.setup();
		render(<ReservationAdminScreen />);

		await user.selectOptions(screen.getByLabelText("Status"), "READY");

		expect(screen.queryByText("RSV-PENDING")).toBeNull();
		expect(screen.getByText("RSV-READY")).toBeInTheDocument();
		expect(hooks.useReservations).toHaveBeenLastCalledWith({
			branchId: null,
			status: "READY",
			date: "",
		});
	});

	it("passes the appointment date to the API query and clears it", async () => {
		const user = userEvent.setup();
		render(<ReservationAdminScreen />);

		fireEvent.change(screen.getByLabelText("Appointment date"), {
			target: { value: "2026-12-14" },
		});

		expect(hooks.useReservations).toHaveBeenLastCalledWith({
			branchId: null,
			status: "ALL",
			date: "2026-12-14",
		});
		expect(screen.getByText("RSV-PENDING")).toBeInTheDocument();
		expect(screen.queryByText("RSV-READY")).toBeNull();
		expect(screen.getByText("1 loaded reservation")).toBeInTheDocument();

		await user.click(screen.getByRole("button", { name: "Clear date" }));

		expect(hooks.useReservations).toHaveBeenLastCalledWith({
			branchId: null,
			status: "ALL",
			date: "",
		});
		expect(screen.getByText("RSV-READY")).toBeInTheDocument();
		expect(screen.getByText("2 loaded reservations")).toBeInTheDocument();
	});

	it("passes the selected branch to the staff list query", async () => {
		const user = userEvent.setup();
		render(<ReservationAdminScreen />);

		await user.selectOptions(screen.getByLabelText("Branch"), "b2");

		expect(hooks.useReservations).toHaveBeenLastCalledWith({
			branchId: "b2",
			status: "ALL",
			date: "",
		});
		expect(screen.queryByText("RSV-PENDING")).toBeNull();
		expect(screen.getByText("RSV-READY")).toBeInTheDocument();
	});

	it("shows a clear not-authorized state when the API returns FORBIDDEN", () => {
		hooks.useReservations.mockReturnValue({
			data: undefined,
			isPending: false,
			error: Object.assign(
				new Error("You do not have permission for this branch"),
				{ data: { code: "FORBIDDEN" } },
			),
			refetch: vi.fn(),
		});

		render(<ReservationAdminScreen />);

		expect(
			screen.getByRole("heading", { name: "Not authorized" }),
		).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
	});

	it("shows the API error and a retry for other failures", () => {
		hooks.useReservations.mockReturnValue({
			data: undefined,
			isPending: false,
			error: Object.assign(new Error("Database unavailable"), {
				data: { code: "INTERNAL_SERVER_ERROR" },
			}),
			refetch: vi.fn(),
		});

		render(<ReservationAdminScreen />);

		expect(
			screen.getByRole("heading", { name: "Could not load reservations" }),
		).toBeInTheDocument();
		expect(screen.getByText("Database unavailable")).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "Try again" }),
		).toBeInTheDocument();
	});
});
