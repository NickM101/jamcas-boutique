import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AddToBag } from "./add-to-bag";
import { CartProvider, useCart } from "./cart-context";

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

function BagCount() {
	const cart = useCart();
	return <p data-testid="bag-count">{cart.itemCount}</p>;
}

const variant = {
	variantId: "v1",
	productName: "Aurora Maxi Dress",
	sku: "JB-DR-001-S-EMR",
	size: "S",
	colour: "Emerald",
	unitPriceMinor: 850_000,
	branchHint: "Chuka Main",
};

describe("AddToBag", () => {
	beforeEach(() => {
		localStorage.clear();
	});

	it("adds the selected quantity to the cart", async () => {
		const user = userEvent.setup();
		render(
			<CartProvider>
				<AddToBag variant={variant} />
				<BagCount />
			</CartProvider>,
		);

		await user.click(screen.getByRole("button", { name: "Increase quantity" }));
		await user.click(screen.getByRole("button", { name: "Add to bag" }));

		expect(screen.getByTestId("bag-count")).toHaveTextContent("2");
		expect(
			screen.getByText(/Added 2 × Aurora Maxi Dress to your bag/),
		).toBeInTheDocument();
		expect(screen.getByRole("link", { name: "View bag" })).toHaveAttribute(
			"href",
			"/cart",
		);
	});

	it("never drops the quantity below one", async () => {
		const user = userEvent.setup();
		render(
			<CartProvider>
				<AddToBag variant={variant} />
			</CartProvider>,
		);

		const decrease = screen.getByRole("button", { name: "Decrease quantity" });
		expect(decrease).toBeDisabled();
		await user.click(decrease);
		await user.click(screen.getByRole("button", { name: "Add to bag" }));

		expect(
			screen.getByText(/Added 1 × Aurora Maxi Dress to your bag/),
		).toBeInTheDocument();
	});
});
