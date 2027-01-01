import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";

import {
	CART_STORAGE_KEY,
	CartProvider,
	parseStoredCart,
	useCart,
} from "./cart-context";
import type { AddToCartInput } from "./types";

const dress: AddToCartInput = {
	variantId: "v1",
	productName: "Aurora Maxi Dress",
	sku: "JB-DR-001-S-EMR",
	size: "S",
	colour: "Emerald",
	unitPriceMinor: 850_000,
};

const jacket: AddToCartInput = {
	variantId: "v2",
	productName: "Linen Blazer",
	sku: "JB-JK-002-M-SND",
	size: "M",
	colour: "Sand",
	unitPriceMinor: 450_050,
};

function Harness() {
	const cart = useCart();
	return (
		<div>
			<p data-testid="hydrated">{String(cart.hydrated)}</p>
			<p data-testid="count">{cart.itemCount}</p>
			<p data-testid="subtotal">{cart.subtotalMinor}</p>
			<ul>
				{cart.items.map((item) => (
					<li key={item.variantId}>{`${item.variantId} x ${item.quantity}`}</li>
				))}
			</ul>
			<button
				type="button"
				onClick={() => cart.addItem({ ...dress, quantity: 1 })}
			>
				add dress
			</button>
			<button
				type="button"
				onClick={() => cart.addItem({ ...dress, quantity: 2 })}
			>
				add two dresses
			</button>
			<button type="button" onClick={() => cart.addItem(jacket)}>
				add jacket
			</button>
			<button type="button" onClick={() => cart.updateQuantity("v1", 3)}>
				set dress 3
			</button>
			<button type="button" onClick={() => cart.removeItem("v1")}>
				remove dress
			</button>
			<button type="button" onClick={() => cart.clearCart()}>
				clear
			</button>
		</div>
	);
}

function renderHarness() {
	return render(
		<CartProvider>
			<Harness />
		</CartProvider>,
	);
}

describe("CartProvider", () => {
	beforeEach(() => {
		localStorage.clear();
	});

	it("adds a variant and merges repeats into one line", async () => {
		const user = userEvent.setup();
		renderHarness();

		await user.click(screen.getByRole("button", { name: "add dress" }));
		await user.click(screen.getByRole("button", { name: "add two dresses" }));

		expect(screen.getByText("v1 x 3")).toBeInTheDocument();
		expect(screen.getByTestId("count")).toHaveTextContent("3");
	});

	it("sums the subtotal in integer minor units", async () => {
		const user = userEvent.setup();
		renderHarness();

		await user.click(screen.getByRole("button", { name: "add dress" }));
		await user.click(screen.getByRole("button", { name: "add jacket" }));

		expect(screen.getByTestId("subtotal")).toHaveTextContent("1300050");
	});

	it("updates a line quantity", async () => {
		const user = userEvent.setup();
		renderHarness();

		await user.click(screen.getByRole("button", { name: "add dress" }));
		await user.click(screen.getByRole("button", { name: "set dress 3" }));

		expect(screen.getByText("v1 x 3")).toBeInTheDocument();
		expect(screen.getByTestId("subtotal")).toHaveTextContent("2550000");
	});

	it("removes one line and clears the whole bag", async () => {
		const user = userEvent.setup();
		renderHarness();

		await user.click(screen.getByRole("button", { name: "add dress" }));
		await user.click(screen.getByRole("button", { name: "add jacket" }));
		await user.click(screen.getByRole("button", { name: "remove dress" }));

		expect(screen.queryByText("v1 x 1")).not.toBeInTheDocument();
		expect(screen.getByText("v2 x 1")).toBeInTheDocument();

		await user.click(screen.getByRole("button", { name: "clear" }));

		expect(screen.getByTestId("count")).toHaveTextContent("0");
		expect(screen.getByTestId("subtotal")).toHaveTextContent("0");
	});

	it("persists the bag to localStorage and restores it on mount", async () => {
		const user = userEvent.setup();
		const first = renderHarness();

		await user.click(screen.getByRole("button", { name: "add dress" }));
		expect(localStorage.getItem(CART_STORAGE_KEY)).toContain("v1");

		first.unmount();
		renderHarness();

		expect(await screen.findByText("v1 x 1")).toBeInTheDocument();
		expect(screen.getByTestId("count")).toHaveTextContent("1");
	});

	it("accepts older stored bags without display fields and newer ones with them", () => {
		const withDisplay = {
			...dress,
			quantity: 1,
			slug: "aurora-maxi-dress",
			imageUrl: "https://example.com/aurora.jpg",
			imageAlt: "Emerald maxi dress",
		};

		const legacy = { ...dress, quantity: 1 };
		expect(parseStoredCart(JSON.stringify([legacy]))).toEqual([legacy]);
		expect(parseStoredCart(JSON.stringify([withDisplay]))).toEqual([
			withDisplay,
		]);
		expect(
			parseStoredCart(JSON.stringify([{ ...withDisplay, slug: 42 }])),
		).toEqual([]);
	});

	it("drops malformed stored entries instead of trusting them", () => {
		localStorage.setItem(
			CART_STORAGE_KEY,
			JSON.stringify([{ variantId: "bad", quantity: -1 }, { nonsense: true }]),
		);

		renderHarness();

		expect(screen.getByTestId("count")).toHaveTextContent("0");
	});
});
