import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps, ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import Dashboard from "./dashboard";

const { useAccountOverview, useDashboardReservations } = vi.hoisted(() => ({
	useAccountOverview: vi.fn(),
	useDashboardReservations: vi.fn(),
}));

vi.mock("./use-dashboard", () => ({
	useAccountOverview,
	useDashboardReservations,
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

const session = {
	user: {
		id: "u1",
		name: "Amina",
		email: "amina@example.test",
	},
} as unknown as ComponentProps<typeof Dashboard>["session"];

const activeReservation = {
	id: "r1",
	reference: "RSV-20261214-ABCD1234",
	status: "CONFIRMED",
	appointment: {
		startAt: "2026-12-20T06:00:00.000Z",
		endAt: "2026-12-20T06:45:00.000Z",
	},
	branch: { id: "b1", name: "Chuka Main" },
	items: [],
};

const completedReservation = {
	...activeReservation,
	id: "r2",
	reference: "RSV-20261210-OLD00000",
	status: "COMPLETED",
};

function mockQueries({
	account,
	reservations,
}: {
	account?: Record<string, unknown>;
	reservations?: Record<string, unknown>;
} = {}) {
	useAccountOverview.mockReturnValue(
		account ?? {
			isPending: false,
			isError: false,
			data: { roles: [], customerProfile: null },
		},
	);
	useDashboardReservations.mockReturnValue(
		reservations ?? { isPending: false, isError: false, data: [] },
	);
}

describe("Dashboard", () => {
	beforeEach(() => {
		useAccountOverview.mockReset();
		useDashboardReservations.mockReset();
	});

	it("greets the signed-in user", () => {
		mockQueries();

		render(<Dashboard session={session} />);

		expect(
			screen.getByRole("heading", { name: "Welcome back, Amina" }),
		).toBeInTheDocument();
		expect(screen.getAllByText("amina@example.test")).not.toHaveLength(0);
	});

	it("shows the next active fitting", () => {
		mockQueries({
			reservations: {
				isPending: false,
				isError: false,
				data: [completedReservation, activeReservation],
			},
		});

		render(<Dashboard session={session} />);

		expect(screen.getByText("RSV-20261214-ABCD1234")).toBeInTheDocument();
		expect(screen.getByText(/Chuka Main/)).toBeInTheDocument();
		expect(screen.getByText("Confirmed")).toBeInTheDocument();
	});

	it("shows an empty state without an active fitting", () => {
		mockQueries({
			reservations: {
				isPending: false,
				isError: false,
				data: [completedReservation],
			},
		});

		render(<Dashboard session={session} />);

		expect(screen.getByText("No upcoming fitting booked.")).toBeInTheDocument();
	});

	it("only shows staff tools when the user has a role", () => {
		mockQueries();

		const { rerender } = render(<Dashboard session={session} />);
		expect(screen.queryByText("Staff tools")).not.toBeInTheDocument();

		mockQueries({
			account: {
				isPending: false,
				isError: false,
				data: {
					roles: [{ role: "OWNER", branchId: null, branchName: null }],
					customerProfile: null,
				},
			},
		});
		rerender(<Dashboard session={session} />);

		expect(screen.getByText("Staff tools")).toBeInTheDocument();
		expect(screen.getByText("OWNER · All branches")).toBeInTheDocument();
		expect(screen.getByRole("link", { name: "Reservations" })).toHaveAttribute(
			"href",
			"/staff/reservations",
		);
	});

	it("renders a loading status while queries are pending", () => {
		mockQueries({
			account: { isPending: true },
			reservations: { isPending: true },
		});

		render(<Dashboard session={session} />);

		expect(screen.getAllByRole("status")).toHaveLength(2);
	});

	it("shows an account error with retry", async () => {
		const user = userEvent.setup();
		const refetch = vi.fn();
		mockQueries({
			account: {
				isPending: false,
				isError: true,
				error: new Error("Database unavailable"),
				refetch,
			},
		});

		render(<Dashboard session={session} />);

		expect(screen.getByText("Database unavailable")).toBeInTheDocument();
		await user.click(screen.getByRole("button", { name: "Try again" }));
		expect(refetch).toHaveBeenCalledOnce();
	});
});
