import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import SignInForm from "./sign-in-form";

vi.mock("next/navigation", () => ({
	useRouter: () => ({ push: vi.fn() }),
}));

vi.mock("@/lib/auth-client", () => ({
	authClient: {
		useSession: () => ({ isPending: false }),
		signIn: { email: vi.fn() },
	},
}));

describe("SignInForm", () => {
	it("renders the email and password fields and the submit button", () => {
		render(<SignInForm onSwitchToSignUp={() => {}} />);

		expect(screen.getByLabelText("Email")).toBeInTheDocument();
		expect(screen.getByLabelText("Password")).toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Sign In" })).toBeInTheDocument();
	});

	it("accepts typed credentials without hitting the network", async () => {
		const user = userEvent.setup();
		render(<SignInForm onSwitchToSignUp={() => {}} />);

		await user.type(screen.getByLabelText("Email"), "shopper@example.com");
		await user.type(screen.getByLabelText("Password"), "correct-horse");

		expect(screen.getByLabelText("Email")).toHaveValue("shopper@example.com");
		expect(screen.getByLabelText("Password")).toHaveValue("correct-horse");
	});
});
