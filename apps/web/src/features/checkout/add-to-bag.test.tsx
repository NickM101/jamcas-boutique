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
};

const otherVariant = {
	...variant,
	variantId: "v2",
	sku: "JB-DR-001-M-EMR",
	size: "M",
};

describe("AddToBag", () => {
	beforeEach(() => {
		localStorage.clear();
	});

	it("shows Added and the View bag row, and they remain", async () => {
		const user = userEvent.setup();
		render(
			<CartProvider>
				<AddToBag variant={variant} />
				<BagCount />
			</CartProvider>,
		);

		await user.click(screen.getByRole("button", { name: "Add to bag" }));

		expect(screen.getByTestId("bag-count")).toHaveTextContent("1");
		expect(screen.getByRole("button", { name: "Added" })).toBeInTheDocument();
		expect(
			screen.getByText("Added Aurora Maxi Dress to your bag."),
		).toBeInTheDocument();
		expect(screen.getByRole("link", { name: "View bag" })).toHaveAttribute(
			"href",
			"/cart",
		);

		// The Added state is not timed: clicking again adds another unit and
		// the confirmation row is still there.
		await user.click(screen.getByRole("button", { name: "Added" }));

		expect(screen.getByTestId("bag-count")).toHaveTextContent("2");
		expect(
			screen.getByText("Added Aurora Maxi Dress to your bag."),
		).toBeInTheDocument();
		expect(screen.getByRole("link", { name: "View bag" })).toBeInTheDocument();
	});

	it("resets to Add to bag when the selected variant changes", async () => {
		const user = userEvent.setup();
		const { rerender } = render(
			<CartProvider>
				<AddToBag key="v1" variant={variant} />
				<BagCount />
			</CartProvider>,
		);

		await user.click(screen.getByRole("button", { name: "Add to bag" }));
		expect(screen.getByRole("button", { name: "Added" })).toBeInTheDocument();

		rerender(
			<CartProvider>
				<AddToBag key="v2" variant={otherVariant} />
				<BagCount />
			</CartProvider>,
		);

		expect(
			screen.getByRole("button", { name: "Add to bag" }),
		).toBeInTheDocument();
		expect(
			screen.queryByText("Added Aurora Maxi Dress to your bag."),
		).not.toBeInTheDocument();
		expect(screen.getByTestId("bag-count")).toHaveTextContent("1");
	});

	it("does not add when the variant is out of stock", async () => {
		const user = userEvent.setup();
		render(
			<CartProvider>
				<AddToBag variant={variant} disabled />
				<BagCount />
			</CartProvider>,
		);

		const button = screen.getByRole("button", { name: "Add to bag" });
		expect(button).toBeDisabled();
		await user.click(button);

		expect(screen.getByTestId("bag-count")).toHaveTextContent("0");
		expect(
			screen.queryByText("Added Aurora Maxi Dress to your bag."),
		).not.toBeInTheDocument();
	});
});
