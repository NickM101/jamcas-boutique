import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import UserMenu from "./user-menu";

const push = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({
	useRouter: () => ({ push }),
}));

vi.mock("@/lib/auth-client", () => ({
	authClient: {
		useSession: () => ({
			isPending: false,
			data: { user: { name: "Amina", email: "amina@example.test" } },
		}),
		signOut: vi.fn(),
	},
}));

describe("UserMenu", () => {
	beforeEach(() => {
		push.mockReset();
	});

	it("opens the account page from the account menu", async () => {
		const user = userEvent.setup();
		render(<UserMenu />);

		await user.click(screen.getByRole("button", { name: "Amina" }));
		await user.click(
			await screen.findByRole("menuitem", { name: "My account" }),
		);

		expect(push).toHaveBeenCalledWith("/account");
		expect(push).not.toHaveBeenCalledWith("/dashboard");
	});

	it("opens the loyalty page from the account menu", async () => {
		const user = userEvent.setup();
		render(<UserMenu />);

		await user.click(screen.getByRole("button", { name: "Amina" }));
		await user.click(await screen.findByRole("menuitem", { name: "Loyalty" }));

		expect(push).toHaveBeenCalledWith("/account/loyalty");
	});

	it("opens the notifications page from the account menu", async () => {
		const user = userEvent.setup();
		render(<UserMenu />);

		await user.click(screen.getByRole("button", { name: "Amina" }));
		await user.click(
			await screen.findByRole("menuitem", { name: "Notifications" }),
		);

		expect(push).toHaveBeenCalledWith("/account/notifications");
	});

	it("opens the measurements page from the account menu", async () => {
		const user = userEvent.setup();
		render(<UserMenu />);

		await user.click(screen.getByRole("button", { name: "Amina" }));
		await user.click(
			await screen.findByRole("menuitem", { name: "Measurements" }),
		);

		expect(push).toHaveBeenCalledWith("/account/measurements");
	});
});
