import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import SignInForm from "./sign-in-form";

const mocks = vi.hoisted(() => ({
	push: vi.fn(),
	signInEmail: vi.fn(),
}));

vi.mock("next/navigation", () => ({
	useRouter: () => ({ push: mocks.push }),
}));

vi.mock("@/lib/auth-client", () => ({
	authClient: {
		useSession: () => ({ isPending: false }),
		signIn: { email: mocks.signInEmail },
	},
}));

vi.mock("sonner", () => ({
	toast: { success: vi.fn(), error: vi.fn() },
}));

async function submitCredentials() {
	const user = userEvent.setup();
	await user.type(screen.getByLabelText("Email"), "shopper@example.com");
	await user.type(screen.getByLabelText("Password"), "correct-horse");
	await user.click(screen.getByRole("button", { name: "Sign In" }));
}

describe("SignInForm", () => {
	beforeEach(() => {
		mocks.push.mockReset();
		mocks.signInEmail.mockReset();
		mocks.signInEmail.mockImplementation(
			async (_credentials, options: { onSuccess: () => void }) => {
				options.onSuccess();
			},
		);
	});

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

	it("returns to the requested page after signing in", async () => {
		render(
			<SignInForm redirectTo="/checkout/RSV-1" onSwitchToSignUp={() => {}} />,
		);

		await submitCredentials();

		await waitFor(() =>
			expect(mocks.push).toHaveBeenCalledWith("/checkout/RSV-1"),
		);
	});

	it("falls back to the account page for an absolute redirect target", async () => {
		render(
			<SignInForm
				redirectTo="https://evil.example"
				onSwitchToSignUp={() => {}}
			/>,
		);

		await submitCredentials();

		await waitFor(() => expect(mocks.push).toHaveBeenCalledWith("/account"));
		expect(mocks.push).not.toHaveBeenCalledWith("https://evil.example");
	});

	it("falls back to the account page for a protocol-relative target", async () => {
		render(
			<SignInForm redirectTo="//evil.example" onSwitchToSignUp={() => {}} />,
		);

		await submitCredentials();

		await waitFor(() => expect(mocks.push).toHaveBeenCalledWith("/account"));
	});
});
