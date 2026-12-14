import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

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
	it("opens the loyalty page from the account menu", async () => {
		const user = userEvent.setup();
		render(<UserMenu />);

		await user.click(screen.getByRole("button", { name: "Amina" }));
		await user.click(await screen.findByRole("menuitem", { name: "Loyalty" }));

		expect(push).toHaveBeenCalledWith("/account/loyalty");
	});
});
