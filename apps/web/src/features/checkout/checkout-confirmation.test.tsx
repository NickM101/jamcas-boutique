import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CheckoutConfirmation } from "./checkout-confirmation";
import { rememberCheckoutAttempt } from "./checkout-session";

const {
	useSaleByReference,
	useConfirmOnlinePayment,
	useCancelSale,
	confirmMutate,
	cancelMutate,
} = vi.hoisted(() => ({
	useSaleByReference: vi.fn(),
	useConfirmOnlinePayment: vi.fn(),
	useCancelSale: vi.fn(),
	confirmMutate: vi.fn(),
	cancelMutate: vi.fn(),
}));

vi.mock("./use-checkout", () => ({
	useSaleByReference,
	useConfirmOnlinePayment,
	useCancelSale,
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

const baseSale = {
	id: "s1",
	reference: "SALE-20261214-ABCD1234",
	status: "PENDING_PAYMENT",
	createdAt: "2026-12-14T06:00:00.000Z",
	expiresAt: "2026-12-14T07:00:00.000Z",
	totalMinor: 850_000,
	loyaltyPointsRequested: 0,
	loyaltyValueMinor: 0,
	payments: [],
	branch: { id: "b1", name: "Chuka Main" },
	items: [
		{
			id: "i1",
			productNameSnapshot: "Aurora Maxi Dress",
			sizeSnapshot: "S",
			colourSnapshot: "Emerald",
			quantity: 1,
			skuSnapshot: "JB-DR-001-S-EMR",
			lineTotalMinor: 850_000,
		},
	],
};

describe("CheckoutConfirmation", () => {
	beforeEach(() => {
		confirmMutate.mockReset();
		cancelMutate.mockReset();
		sessionStorage.clear();

		useSaleByReference.mockReturnValue({
			isPending: false,
			isError: false,
			data: baseSale,
		});
		useConfirmOnlinePayment.mockReturnValue({
			mutate: confirmMutate,
			isPending: false,
			error: null,
			data: null,
		});
		useCancelSale.mockReturnValue({
			mutate: cancelMutate,
			isPending: false,
			error: null,
		});
	});

	it("shows a loading state", () => {
		useSaleByReference.mockReturnValue({ isPending: true });

		render(<CheckoutConfirmation reference={baseSale.reference} />);

		expect(screen.getByRole("status")).toHaveAttribute("aria-busy", "true");
	});

	it("shows the not-found state for an unknown reference", () => {
		useSaleByReference.mockReturnValue({
			isPending: false,
			isError: false,
			data: null,
		});

		render(<CheckoutConfirmation reference="SALE-UNKNOWN" />);

		expect(screen.getByText("Order not found")).toBeInTheDocument();
	});

	it("offers the clearly-labelled mock payment for a pending order", async () => {
		const user = userEvent.setup();
		rememberCheckoutAttempt(baseSale.reference, null);

		render(<CheckoutConfirmation reference={baseSale.reference} />);

		expect(screen.getByText(/Test mode/)).toBeInTheDocument();
		await user.click(
			screen.getByRole("button", { name: "Pay now (test mode)" }),
		);

		expect(confirmMutate).toHaveBeenCalledWith({
			reference: baseSale.reference,
		});
	});

	it("uses a neutral payment check when a provider URL was returned", () => {
		rememberCheckoutAttempt(
			baseSale.reference,
			"https://checkout.paystack.com/example",
		);

		render(<CheckoutConfirmation reference={baseSale.reference} />);

		expect(
			screen.getByRole("button", { name: "Check payment status" }),
		).toBeInTheDocument();
		expect(screen.queryByText(/Test mode/)).not.toBeInTheDocument();
	});

	it("confirms cancellation in two steps", async () => {
		const user = userEvent.setup();
		render(<CheckoutConfirmation reference={baseSale.reference} />);

		await user.click(screen.getByRole("button", { name: "Cancel order" }));
		await user.click(
			screen.getByRole("button", { name: "Confirm cancellation" }),
		);

		expect(cancelMutate).toHaveBeenCalledWith(
			{ saleId: "s1", reason: "Cancelled by customer" },
			expect.objectContaining({ onSettled: expect.any(Function) }),
		);
	});

	it("shows collection instructions for a paid order", () => {
		useSaleByReference.mockReturnValue({
			isPending: false,
			isError: false,
			data: { ...baseSale, status: "PAID" },
		});

		render(<CheckoutConfirmation reference={baseSale.reference} />);

		expect(
			screen.getByRole("heading", { name: "Payment received" }),
		).toBeInTheDocument();
		expect(screen.getByText(/Collect at:/)).toBeInTheDocument();
		expect(screen.getAllByText(/Chuka Main/).length).toBeGreaterThan(0);
	});

	it("explains an expired order and links back to the catalogue", () => {
		useSaleByReference.mockReturnValue({
			isPending: false,
			isError: false,
			data: { ...baseSale, status: "EXPIRED" },
		});

		render(<CheckoutConfirmation reference={baseSale.reference} />);

		expect(
			screen.getByRole("heading", { name: "This order expired" }),
		).toBeInTheDocument();
		expect(
			screen.getByRole("link", { name: "Back to the catalogue" }),
		).toHaveAttribute("href", "/");
	});

	it("surfaces a payment confirmation failure", () => {
		useConfirmOnlinePayment.mockReturnValue({
			mutate: confirmMutate,
			isPending: false,
			data: { outcome: "FAILED" },
			error: null,
		});

		render(<CheckoutConfirmation reference={baseSale.reference} />);

		expect(screen.getByRole("status")).toHaveTextContent(/The payment failed/);
	});

	it("shows the loyalty tender and the reduced amount payable", () => {
		useSaleByReference.mockReturnValue({
			isPending: false,
			isError: false,
			data: {
				...baseSale,
				status: "PAID",
				loyaltyPointsRequested: 200,
				loyaltyValueMinor: 20_000,
				payments: [
					{ id: "p1", method: "LOYALTY", amountMinor: 20_000 },
					{ id: "p2", method: "CARD", amountMinor: 830_000 },
				],
			},
		});

		render(<CheckoutConfirmation reference={baseSale.reference} />);

		expect(screen.getByText("Loyalty points (200 pts)")).toBeInTheDocument();
		expect(screen.getByText("-KES 200")).toBeInTheDocument();
		expect(screen.getByText("KES 8,300")).toBeInTheDocument();
		expect(screen.getByText("Merchandise total")).toBeInTheDocument();
	});
});
