import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { CheckoutScreen } from "./checkout-screen";

const {
	useCart,
	useCheckoutBranches,
	useAccountProfile,
	useCreateCheckout,
	mutate,
	push,
	clearCart,
} = vi.hoisted(() => ({
	useCart: vi.fn(),
	useCheckoutBranches: vi.fn(),
	useAccountProfile: vi.fn(),
	useCreateCheckout: vi.fn(),
	mutate: vi.fn(),
	push: vi.fn(),
	clearCart: vi.fn(),
}));

vi.mock("./use-checkout", () => ({
	useCheckoutBranches,
	useAccountProfile,
	useCreateCheckout,
}));

vi.mock("./cart-context", () => ({ useCart }));

vi.mock("next/navigation", () => ({
	useRouter: () => ({ push }),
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

const cart = {
	hydrated: true,
	items: [
		{
			variantId: "v1",
			quantity: 2,
			productName: "Aurora Maxi Dress",
			sku: "JB-DR-001-S-EMR",
			size: "S",
			colour: "Emerald",
			unitPriceMinor: 850_000,
		},
	],
	itemCount: 2,
	subtotalMinor: 1_700_000,
	clearCart,
	addItem: vi.fn(),
	updateQuantity: vi.fn(),
	removeItem: vi.fn(),
};

describe("CheckoutScreen", () => {
	beforeEach(() => {
		mutate.mockReset();
		push.mockReset();
		clearCart.mockReset();
		sessionStorage.clear();

		useCart.mockReturnValue(cart);
		useCheckoutBranches.mockReturnValue({
			isPending: false,
			isError: false,
			data: [{ id: "b1", name: "Chuka Main" }],
		});
		useAccountProfile.mockReturnValue({
			data: {
				customerProfile: {
					fullName: "Wanjiku Kamau",
					phone: "0712 345 678",
				},
			},
		});
		useCreateCheckout.mockReturnValue({
			mutate,
			isPending: false,
			error: null,
		});
	});

	it("prefills contact details and submits the bag", async () => {
		const user = userEvent.setup();
		render(<CheckoutScreen defaultName="Wanjiku" />);

		expect(screen.getByLabelText("Full name")).toHaveValue("Wanjiku Kamau");
		expect(screen.getByLabelText("Phone")).toHaveValue("0712 345 678");

		await user.type(
			screen.getByLabelText("Order notes"),
			"Please hold until Saturday.",
		);
		await user.click(screen.getByRole("button", { name: "Place order" }));

		expect(mutate).toHaveBeenCalledWith(
			expect.objectContaining({
				branchId: "b1",
				items: [{ variantId: "v1", quantity: 2 }],
				fullName: "Wanjiku Kamau",
				phone: "0712 345 678",
				notes: "Please hold until Saturday.",
				callbackUrl: expect.stringContaining("/checkout"),
			}),
			expect.objectContaining({ onSuccess: expect.any(Function) }),
		);
	});

	it("blocks submission when contact details are missing", async () => {
		const user = userEvent.setup();
		render(<CheckoutScreen />);

		await user.clear(screen.getByLabelText("Full name"));
		await user.clear(screen.getByLabelText("Phone"));
		await user.click(screen.getByRole("button", { name: "Place order" }));

		expect(screen.getByText("Enter your full name.")).toBeInTheDocument();
		expect(screen.getByText("Enter a valid phone number.")).toBeInTheDocument();
		expect(mutate).not.toHaveBeenCalled();
	});

	it("shows a clear message for an out-of-stock conflict", () => {
		useCreateCheckout.mockReturnValue({
			mutate,
			isPending: false,
			error: { message: "Insufficient stock", data: { code: "CONFLICT" } },
		});

		render(<CheckoutScreen />);

		expect(screen.getByRole("alert")).toHaveTextContent(
			/Some pieces in your bag are no longer available/,
		);
	});

	it("offers a sign-in link when the session expired", () => {
		useCreateCheckout.mockReturnValue({
			mutate,
			isPending: false,
			error: { message: "Unauthorized", data: { code: "UNAUTHORIZED" } },
		});

		render(<CheckoutScreen />);

		expect(screen.getByRole("alert")).toHaveTextContent(/session has expired/);
		expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
			"href",
			"/login",
		);
	});

	it("navigates to the confirmation page after a mock checkout", async () => {
		const user = userEvent.setup();
		mutate.mockImplementation(
			(_input: unknown, options: { onSuccess: (result: unknown) => void }) => {
				options.onSuccess({
					reference: "SALE-20261214-ABCD1234",
					authorizationUrl: null,
				});
			},
		);
		render(<CheckoutScreen />);

		await user.click(screen.getByRole("button", { name: "Place order" }));

		expect(clearCart).toHaveBeenCalledTimes(1);
		expect(push).toHaveBeenCalledWith("/checkout/SALE-20261214-ABCD1234");
	});

	it("shows an empty state when the bag has nothing", () => {
		useCart.mockReturnValue({
			...cart,
			items: [],
			itemCount: 0,
			subtotalMinor: 0,
		});

		render(<CheckoutScreen />);

		expect(screen.getByText("Nothing to check out")).toBeInTheDocument();
	});
});
