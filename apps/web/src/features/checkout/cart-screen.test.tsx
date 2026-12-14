import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { CART_STORAGE_KEY, CartProvider } from "./cart-context";
import { CartScreen } from "./cart-screen";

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

const dress = {
	variantId: "v1",
	quantity: 2,
	productName: "Aurora Maxi Dress",
	sku: "JB-DR-001-S-EMR",
	size: "S",
	colour: "Emerald",
	unitPriceMinor: 850_000,
};

function renderCart() {
	return render(
		<CartProvider>
			<CartScreen />
		</CartProvider>,
	);
}

describe("CartScreen", () => {
	beforeEach(() => {
		localStorage.clear();
	});

	it("shows the empty state", () => {
		renderCart();

		expect(screen.getByText("Your bag is empty")).toBeInTheDocument();
		expect(
			screen.getByRole("link", { name: "Browse the shop" }),
		).toHaveAttribute("href", "/");
	});

	it("renders bag lines, quantities and the subtotal", () => {
		localStorage.setItem(CART_STORAGE_KEY, JSON.stringify([dress]));

		renderCart();

		expect(screen.getByText("Aurora Maxi Dress")).toBeInTheDocument();
		expect(screen.getByText("2 items in your bag")).toBeInTheDocument();
		expect(screen.getAllByText(/17,000\.00/).length).toBeGreaterThan(0);
		expect(
			screen.getByRole("link", { name: "Go to checkout" }),
		).toHaveAttribute("href", "/checkout");
	});

	it("increases a quantity and recalculates the subtotal", async () => {
		const user = userEvent.setup();
		localStorage.setItem(CART_STORAGE_KEY, JSON.stringify([dress]));
		renderCart();

		await user.click(
			screen.getByRole("button", {
				name: "Increase quantity of Aurora Maxi Dress",
			}),
		);

		expect(
			screen.getByLabelText("Quantity of Aurora Maxi Dress"),
		).toHaveTextContent("3");
		expect(screen.getAllByText(/25,500\.00/).length).toBeGreaterThan(0);
	});

	it("removes a line and returns to the empty state", async () => {
		const user = userEvent.setup();
		localStorage.setItem(CART_STORAGE_KEY, JSON.stringify([dress]));
		renderCart();

		await user.click(
			screen.getByRole("button", {
				name: "Remove Aurora Maxi Dress from bag",
			}),
		);

		expect(screen.getByText("Your bag is empty")).toBeInTheDocument();
	});
});
