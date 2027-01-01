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
	useLoyaltySummary,
	useRedemptionPreview,
	mutate,
	push,
	clearCart,
} = vi.hoisted(() => ({
	useCart: vi.fn(),
	useCheckoutBranches: vi.fn(),
	useAccountProfile: vi.fn(),
	useCreateCheckout: vi.fn(),
	useLoyaltySummary: vi.fn(),
	useRedemptionPreview: vi.fn(),
	mutate: vi.fn(),
	push: vi.fn(),
	clearCart: vi.fn(),
}));

vi.mock("./use-checkout", () => ({
	useCheckoutBranches,
	useAccountProfile,
	useCreateCheckout,
	useLoyaltySummary,
	useRedemptionPreview,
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
		useLoyaltySummary.mockReturnValue({
			data: { pointsBalance: 0, rule: null, transactions: [] },
			isPending: false,
		});
		useRedemptionPreview.mockReturnValue({
			data: undefined,
			isPending: false,
			isError: false,
		});
	});

	const loyaltyRule = {
		earnRatePointsPerHundred: 1,
		redeemValueMinorPerPoint: 100,
		minRedeemPoints: 100,
		maxRedeemPercent: 50,
	};

	function enableLoyalty(overrides: Record<string, unknown> = {}) {
		useLoyaltySummary.mockReturnValue({
			data: { pointsBalance: 500, rule: loyaltyRule, transactions: [] },
			isPending: false,
		});
		useRedemptionPreview.mockReturnValue({
			data: {
				points: 0,
				valueMinor: 0,
				maxRedeemablePoints: 500,
				maxValueMinor: 850_000,
			},
			isPending: false,
			isError: false,
			...overrides,
		});
	}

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

	it("shows the product photo and quantity stepper in the summary", async () => {
		const user = userEvent.setup();
		useCart.mockReturnValue({
			...cart,
			items: [
				{
					...cart.items[0],
					imageUrl: "https://example.com/aurora.jpg",
					imageAlt: "Emerald maxi dress",
				},
			],
		});

		const { container } = render(<CheckoutScreen />);

		const image = container.querySelector(
			'img[src="https://example.com/aurora.jpg"]',
		);
		expect(image).not.toBeNull();
		expect(image).toHaveAttribute("alt", "");

		await user.click(
			screen.getByRole("button", {
				name: "Increase quantity of Aurora Maxi Dress",
			}),
		);
		expect(cart.updateQuantity).toHaveBeenCalledWith("v1", 3);
	});

	it("keeps every line reachable in the summary when the bag is long", () => {
		const items = Array.from({ length: 10 }, (_, index) => ({
			...cart.items[0],
			variantId: `v${index + 1}`,
			productName: `Piece ${index + 1}`,
			quantity: 1,
		}));
		useCart.mockReturnValue({ ...cart, items, itemCount: 10 });

		render(<CheckoutScreen />);

		for (const item of items) {
			expect(screen.getByText(item.productName)).toBeInTheDocument();
		}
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

	it("hides the loyalty control without points or a rule", () => {
		render(<CheckoutScreen />);

		expect(screen.queryByText("Use loyalty points")).not.toBeInTheDocument();

		useLoyaltySummary.mockReturnValue({
			data: { pointsBalance: 500, rule: null, transactions: [] },
			isPending: false,
		});

		render(<CheckoutScreen />);

		expect(screen.queryByText("Use loyalty points")).not.toBeInTheDocument();
	});

	it("shows the redemption value from the preview", async () => {
		const user = userEvent.setup();
		enableLoyalty({
			data: {
				points: 250,
				valueMinor: 25_000,
				maxRedeemablePoints: 500,
				maxValueMinor: 850_000,
			},
		});

		render(<CheckoutScreen />);
		await user.type(screen.getByLabelText("Points to use"), "250");

		expect(screen.getByText("250 points = KES 250 off")).toBeInTheDocument();
	});

	it("fills the maximum redeemable points", async () => {
		const user = userEvent.setup();
		enableLoyalty();

		render(<CheckoutScreen />);
		await user.click(screen.getByRole("button", { name: "Use max" }));

		expect(screen.getByLabelText("Points to use")).toHaveValue("500");
	});

	it("blocks an invalid redemption", async () => {
		const user = userEvent.setup();
		enableLoyalty({
			data: {
				points: 50,
				valueMinor: 5_000,
				maxRedeemablePoints: 500,
				maxValueMinor: 850_000,
				reason: "At least 100 points are required",
			},
		});

		render(<CheckoutScreen />);
		await user.type(screen.getByLabelText("Points to use"), "50");
		await user.click(screen.getByRole("button", { name: "Place order" }));

		expect(
			screen.getByText("At least 100 points are required"),
		).toBeInTheDocument();
		expect(mutate).not.toHaveBeenCalled();
	});

	it("sends valid loyalty points with the checkout", async () => {
		const user = userEvent.setup();
		enableLoyalty({
			data: {
				points: 250,
				valueMinor: 25_000,
				maxRedeemablePoints: 500,
				maxValueMinor: 850_000,
			},
		});

		render(<CheckoutScreen />);
		await user.type(screen.getByLabelText("Points to use"), "250");
		await user.click(screen.getByRole("button", { name: "Place order" }));

		expect(mutate).toHaveBeenCalledWith(
			expect.objectContaining({ loyaltyPoints: 250 }),
			expect.objectContaining({ onSuccess: expect.any(Function) }),
		);
	});

	it("shows the reduced amount payable in the summary", async () => {
		const user = userEvent.setup();
		enableLoyalty({
			data: {
				points: 250,
				valueMinor: 25_000,
				maxRedeemablePoints: 500,
				maxValueMinor: 850_000,
			},
		});

		render(<CheckoutScreen />);
		await user.type(screen.getByLabelText("Points to use"), "250");

		expect(screen.getByText("Loyalty points (250 pts)")).toBeInTheDocument();
		expect(screen.getByText("-KES 250")).toBeInTheDocument();
		expect(screen.getByText("KES 16,750")).toBeInTheDocument();
		expect(screen.getByText("Merchandise total")).toBeInTheDocument();
	});

	it("clears points when a smaller cart total invalidates them", async () => {
		const user = userEvent.setup();
		enableLoyalty();

		const { rerender } = render(<CheckoutScreen />);
		await user.type(screen.getByLabelText("Points to use"), "400");

		// 50% of KES 500 caps the redemption at 250 points, so 400 no longer fits.
		useCart.mockReturnValue({ ...cart, subtotalMinor: 50_000 });
		rerender(<CheckoutScreen />);

		expect(screen.getByLabelText("Points to use")).toHaveValue("");
	});
});
