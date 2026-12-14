import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps, ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import Dashboard from "./dashboard";

const {
	useAccountOverview,
	useDashboardReservations,
	useDashboardLoyalty,
	useDashboardRecommendations,
} = vi.hoisted(() => ({
	useAccountOverview: vi.fn(),
	useDashboardReservations: vi.fn(),
	useDashboardLoyalty: vi.fn(),
	useDashboardRecommendations: vi.fn(),
}));

vi.mock("./use-dashboard", () => ({
	useAccountOverview,
	useDashboardReservations,
	useDashboardLoyalty,
	useDashboardRecommendations,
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
	loyalty,
	recommendations,
}: {
	account?: Record<string, unknown>;
	reservations?: Record<string, unknown>;
	loyalty?: Record<string, unknown>;
	recommendations?: Record<string, unknown>;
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
	useDashboardLoyalty.mockReturnValue(
		loyalty ?? {
			isPending: false,
			isError: false,
			data: { pointsBalance: 0, rule: null, transactions: [] },
		},
	);
	useDashboardRecommendations.mockReturnValue(
		recommendations ?? { isPending: false, isError: false, data: [] },
	);
}

describe("Dashboard", () => {
	beforeEach(() => {
		useAccountOverview.mockReset();
		useDashboardReservations.mockReset();
		useDashboardLoyalty.mockReset();
		useDashboardRecommendations.mockReset();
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
			loyalty: { isPending: true },
			recommendations: { isPending: true },
		});

		render(<Dashboard session={session} />);

		expect(screen.getAllByRole("status")).toHaveLength(4);
	});

	it("shows the loyalty balance with a link to the loyalty page", () => {
		mockQueries({
			loyalty: {
				isPending: false,
				isError: false,
				data: {
					pointsBalance: 320,
					rule: {
						earnRatePointsPerHundred: 1,
						redeemValueMinorPerPoint: 100,
						minRedeemPoints: 100,
						maxRedeemPercent: 50,
					},
					transactions: [],
				},
			},
		});

		render(<Dashboard session={session} />);

		expect(screen.getByText("320")).toBeInTheDocument();
		expect(
			screen.getByText(/Earn 1 point per KES 100 spent/),
		).toBeInTheDocument();
		expect(screen.getByRole("link", { name: "View loyalty" })).toHaveAttribute(
			"href",
			"/account/loyalty",
		);
	});

	it("shows a loyalty error with retry", async () => {
		const user = userEvent.setup();
		const refetch = vi.fn();
		mockQueries({
			loyalty: {
				isPending: false,
				isError: true,
				error: new Error("Loyalty unavailable"),
				refetch,
			},
		});

		render(<Dashboard session={session} />);

		expect(screen.getByText("Loyalty unavailable")).toBeInTheDocument();
		const retryButtons = screen.getAllByRole("button", { name: "Try again" });
		await user.click(retryButtons[retryButtons.length - 1] as HTMLElement);
		expect(refetch).toHaveBeenCalledOnce();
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

	it("shows recommendations with reason, price and product link", () => {
		mockQueries({
			recommendations: {
				isPending: false,
				isError: false,
				data: [
					{
						productId: "p1",
						name: "Aurora Maxi Dress",
						styleNumber: "JB-DR-001",
						slug: "aurora-maxi-dress",
						priceMinor: 850_000,
						reason: "Because you viewed this style",
					},
				],
			},
		});

		render(<Dashboard session={session} />);

		expect(screen.getByText("Aurora Maxi Dress")).toBeInTheDocument();
		expect(
			screen.getByText("Because you viewed this style"),
		).toBeInTheDocument();
		expect(screen.getByText("KES 8,500")).toBeInTheDocument();
		expect(
			screen.getByRole("link", { name: "Aurora Maxi Dress" }),
		).toHaveAttribute("href", "/products/aurora-maxi-dress");
	});

	it("shows a recommendations empty state", () => {
		mockQueries();

		render(<Dashboard session={session} />);

		expect(
			screen.getByText(
				"Browse a few pieces and we will suggest styles that suit you.",
			),
		).toBeInTheDocument();
	});

	it("shows a recommendations error with retry", async () => {
		const user = userEvent.setup();
		const refetch = vi.fn();
		mockQueries({
			recommendations: {
				isPending: false,
				isError: true,
				error: new Error("Recommendations unavailable"),
				refetch,
			},
		});

		render(<Dashboard session={session} />);

		expect(screen.getByText("Recommendations unavailable")).toBeInTheDocument();
		await user.click(screen.getByRole("button", { name: "Try again" }));
		expect(refetch).toHaveBeenCalledOnce();
	});
});
