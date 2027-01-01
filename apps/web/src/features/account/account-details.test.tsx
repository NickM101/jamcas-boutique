import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AccountDetails } from "./account-details";

const useAccountOverview = vi.hoisted(() => vi.fn());
const useUpdateAccountProfile = vi.hoisted(() => vi.fn());
const authUpdateUser = vi.hoisted(() => vi.fn());
const authChangeEmail = vi.hoisted(() => vi.fn());
const authChangePassword = vi.hoisted(() => vi.fn());

vi.mock("./use-account", () => ({
	useAccountOverview,
	useUpdateAccountProfile,
}));

vi.mock("@/lib/auth-client", () => ({
	authClient: {
		updateUser: authUpdateUser,
		changeEmail: authChangeEmail,
		changePassword: authChangePassword,
	},
}));

const summary = {
	loyaltyPointsBalance: 120,
	loyaltyPointsHeld: 0,
	unreadNotificationCount: 2,
	latestMeasurementAt: "2026-12-01T09:00:00.000Z",
	upcomingReservation: {
		reference: "RES-1",
		status: "CONFIRMED",
		startAt: "2026-12-20T09:00:00.000Z",
	},
	orderCount: 3,
};

function mockAccount(overrides: Record<string, unknown> = {}) {
	useAccountOverview.mockReturnValue({
		isPending: false,
		isError: false,
		data: {
			user: {
				name: "Amina Njeri",
				email: "amina@example.test",
				emailVerified: false,
				createdAt: "2026-01-15T09:00:00.000Z",
			},
			roles: [],
			customerProfile: {
				id: "c1",
				fullName: "Amina Njeri",
				phone: null,
				notes: null,
				engagementOptOut: false,
				createdAt: "2026-01-15T09:00:00.000Z",
				updatedAt: "2026-01-15T09:00:00.000Z",
			},
			summary,
		},
		refetch: vi.fn(),
		...overrides,
	});
}

describe("AccountDetails", () => {
	beforeEach(() => {
		useAccountOverview.mockReset();
		useUpdateAccountProfile.mockReset();
		useUpdateAccountProfile.mockReturnValue({
			mutateAsync: vi.fn().mockResolvedValue({}),
			isPending: false,
		});
		authUpdateUser.mockReset();
		authUpdateUser.mockResolvedValue({ data: {}, error: null });
		authChangeEmail.mockReset();
		authChangeEmail.mockResolvedValue({ data: {}, error: null });
		authChangePassword.mockReset();
		authChangePassword.mockResolvedValue({ data: {}, error: null });
	});

	it("shows editable name and phone plus the account summary", () => {
		mockAccount();

		render(<AccountDetails />);

		expect(screen.getByLabelText("Full name")).toHaveValue("Amina Njeri");
		expect(screen.getByLabelText(/Phone/)).toHaveValue("");
		expect(screen.getAllByText(/amina@example\.test/).length).toBeGreaterThan(
			0,
		);
		expect(screen.getByText("Customer account")).toBeInTheDocument();
		expect(screen.getByText("120 available")).toBeInTheDocument();
		expect(screen.getByText("2 unread")).toBeInTheDocument();
		expect(screen.getByText("3 purchases")).toBeInTheDocument();
		expect(
			screen.getByRole("link", { name: /Loyalty points/ }),
		).toHaveAttribute("href", "/account/loyalty");
		expect(screen.getAllByText(/Not verified/)[0]).toBeInTheDocument();
	});

	it("shows the saved phone number when the profile has one", () => {
		mockAccount({
			data: {
				user: {
					name: "Amina Njeri",
					email: "amina@example.test",
					emailVerified: true,
					createdAt: "2026-01-15T09:00:00.000Z",
				},
				roles: [],
				customerProfile: {
					id: "c1",
					fullName: "Amina Njeri",
					phone: "+254700000000",
					notes: "Prefers emerald",
					engagementOptOut: true,
					createdAt: "2026-01-15T09:00:00.000Z",
					updatedAt: "2026-01-15T09:00:00.000Z",
				},
				summary,
			},
		});

		render(<AccountDetails />);

		expect(screen.getByLabelText(/Phone/)).toHaveValue("+254700000000");
		expect(screen.getByLabelText(/Notes/)).toHaveValue("Prefers emerald");
		expect(screen.getAllByText(/Verified/).length).toBeGreaterThan(0);
	});

	it("saves a changed phone through the profile mutation", async () => {
		const user = userEvent.setup();
		const mutateAsync = vi.fn().mockResolvedValue({});
		useUpdateAccountProfile.mockReturnValue({
			mutateAsync,
			isPending: false,
		});
		mockAccount();

		render(<AccountDetails />);

		await user.type(screen.getByLabelText(/Phone/), "+254711122233");
		await user.click(screen.getByRole("button", { name: "Save details" }));

		await waitFor(() => {
			expect(mutateAsync).toHaveBeenCalledWith({
				phone: "+254711122233",
			});
		});
		expect(authUpdateUser).not.toHaveBeenCalled();
		expect(
			await screen.findByText("Your details are saved."),
		).toBeInTheDocument();
	});

	it("updates the Better Auth name when the name changes", async () => {
		const user = userEvent.setup();
		mockAccount();

		render(<AccountDetails />);

		const name = screen.getByLabelText("Full name");
		await user.clear(name);
		await user.type(name, "Amina Wanjiru");
		await user.click(screen.getByRole("button", { name: "Save details" }));

		await waitFor(() => {
			expect(authUpdateUser).toHaveBeenCalledWith({
				name: "Amina Wanjiru",
			});
		});
	});

	it("changes email and password through Better Auth", async () => {
		const user = userEvent.setup();
		mockAccount();

		render(<AccountDetails />);

		await user.type(screen.getByLabelText("New email"), "new@example.test");
		await user.click(screen.getByRole("button", { name: "Change email" }));
		await waitFor(() => {
			expect(authChangeEmail).toHaveBeenCalledWith({
				newEmail: "new@example.test",
				callbackURL: "/account",
			});
		});

		await user.type(screen.getByLabelText("Current password"), "old-password");
		await user.type(
			screen.getByLabelText("New password"),
			"brand-new-password",
		);
		await user.type(
			screen.getByLabelText("Confirm new password"),
			"brand-new-password",
		);
		await user.click(screen.getByRole("button", { name: "Change password" }));
		await waitFor(() => {
			expect(authChangePassword).toHaveBeenCalledWith({
				currentPassword: "old-password",
				newPassword: "brand-new-password",
				revokeOtherSessions: true,
			});
		});
	});

	it("only shows staff tools when the user has a role", () => {
		mockAccount();

		const { rerender } = render(<AccountDetails />);
		expect(screen.queryByText("Staff tools")).not.toBeInTheDocument();

		mockAccount({
			data: {
				user: {
					name: "Amina Njeri",
					email: "amina@example.test",
					emailVerified: false,
				},
				roles: [{ role: "OWNER", branchId: null, branchName: null }],
				customerProfile: null,
				summary,
			},
		});
		rerender(<AccountDetails />);

		expect(screen.getByText("Staff tools")).toBeInTheDocument();
		expect(screen.getByText("OWNER")).toBeInTheDocument();
		expect(screen.getByRole("link", { name: "Reservations" })).toHaveAttribute(
			"href",
			"/staff/reservations",
		);
	});

	it("renders a loading status while the query is pending", () => {
		mockAccount({ isPending: true, data: undefined });

		render(<AccountDetails />);

		expect(screen.getByRole("status")).toBeInTheDocument();
	});

	it("shows an error with retry", async () => {
		const user = userEvent.setup();
		const refetch = vi.fn();
		mockAccount({
			isError: true,
			error: new Error("Database unavailable"),
			data: undefined,
			refetch,
		});

		render(<AccountDetails />);

		expect(screen.getByText("Database unavailable")).toBeInTheDocument();
		await user.click(screen.getByRole("button", { name: "Try again" }));
		expect(refetch).toHaveBeenCalledOnce();
	});
});
