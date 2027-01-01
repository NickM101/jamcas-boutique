import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AccountNav } from "./account-nav";

const mocks = vi.hoisted(() => ({
	push: vi.fn(),
	signOut: vi.fn(),
	pathname: "/account/orders",
}));

vi.mock("next/navigation", () => ({
	usePathname: () => mocks.pathname,
	useRouter: () => ({ push: mocks.push }),
}));

vi.mock("@/lib/auth-client", () => ({
	authClient: { signOut: mocks.signOut },
}));

describe("AccountNav", () => {
	beforeEach(() => {
		mocks.push.mockReset();
		mocks.signOut.mockReset();
		mocks.pathname = "/account/orders";
	});

	it("greets the signed-in user and links every account section", () => {
		render(<AccountNav userName="Amina" />);

		expect(screen.getByText("Hello Amina")).toBeInTheDocument();
		expect(screen.getByRole("link", { name: "My account" })).toHaveAttribute(
			"href",
			"/account",
		);
		expect(screen.getByRole("link", { name: "My purchases" })).toHaveAttribute(
			"href",
			"/account/orders",
		);
		expect(screen.getByRole("link", { name: "Returns" })).toHaveAttribute(
			"href",
			"/account/returns",
		);
		expect(
			screen.getByRole("link", { name: "My reservations" }),
		).toHaveAttribute("href", "/account/reservations");
		expect(
			screen.getByRole("link", { name: "My measurements" }),
		).toHaveAttribute("href", "/account/measurements");
		expect(
			screen.getByRole("link", { name: "Loyalty points" }),
		).toHaveAttribute("href", "/account/loyalty");
		expect(screen.getByRole("link", { name: "Notifications" })).toHaveAttribute(
			"href",
			"/account/notifications",
		);
		expect(screen.getByRole("link", { name: "Wishlist" })).toHaveAttribute(
			"href",
			"/wishlist",
		);
		expect(screen.getByRole("link", { name: "Help" })).toHaveAttribute(
			"href",
			"/account/help",
		);
	});

	it("marks the current section as the current page", () => {
		render(<AccountNav userName="Amina" />);

		expect(screen.getByRole("link", { name: "My purchases" })).toHaveAttribute(
			"aria-current",
			"page",
		);
		expect(
			screen.getByRole("link", { name: "My account" }),
		).not.toHaveAttribute("aria-current");
	});

	it("marks My account current only on the account landing page", () => {
		mocks.pathname = "/account";

		render(<AccountNav userName="Amina" />);

		expect(screen.getByRole("link", { name: "My account" })).toHaveAttribute(
			"aria-current",
			"page",
		);
	});

	it("signs out and returns home", async () => {
		const user = userEvent.setup();
		mocks.signOut.mockImplementation(
			(options: { fetchOptions: { onSuccess: () => void } }) => {
				options.fetchOptions.onSuccess();
			},
		);

		render(<AccountNav userName="Amina" />);
		await user.click(screen.getByRole("button", { name: /Sign out/ }));

		expect(mocks.signOut).toHaveBeenCalledOnce();
		expect(mocks.push).toHaveBeenCalledWith("/");
	});
});
