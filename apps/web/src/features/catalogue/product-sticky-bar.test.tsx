import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";

import { CartProvider, useCart } from "@/features/checkout/cart-context";
import { WishlistProvider } from "@/features/wishlist/wishlist-context";

import { ProductStickyBar } from "./product-sticky-bar";

function BagCount() {
	const cart = useCart();
	return <p data-testid="bag-count">{cart.itemCount}</p>;
}

const item = {
	slug: "aurora-maxi-dress",
	name: "Aurora Maxi Dress",
	imageUrl: null,
	imageAlt: null,
	priceMinor: 850_000,
};

const variant = {
	variantId: "v1",
	productName: "Aurora Maxi Dress",
	sku: "JB-DR-001-S-EMR",
	size: "S",
	colour: "Emerald",
	unitPriceMinor: 850_000,
};

function bar(
	variantId: string,
	options: { imageUrl?: string; itemImageUrl?: string | null } = {},
) {
	return (
		<CartProvider>
			<WishlistProvider>
				<ProductStickyBar
					visible
					item={{ ...item, imageUrl: options.itemImageUrl ?? null }}
					variant={{ ...variant, variantId }}
					imageUrl={options.imageUrl}
				/>
				<BagCount />
			</WishlistProvider>
		</CartProvider>
	);
}

describe("ProductStickyBar", () => {
	beforeEach(() => {
		localStorage.clear();
	});

	it("swaps to Added after adding, without the confirmation row", async () => {
		const user = userEvent.setup();
		render(bar("v1"));

		await user.click(screen.getByRole("button", { name: "Add to bag" }));

		expect(screen.getByTestId("bag-count")).toHaveTextContent("1");
		expect(screen.getByRole("button", { name: "Added" })).toBeInTheDocument();
		// The "Added … to your bag." + View bag row lives only in the main
		// add-to-bag controls above; the sticky bar stays a single row.
		expect(
			screen.queryByText("Added Aurora Maxi Dress to your bag."),
		).not.toBeInTheDocument();
		expect(
			screen.queryByRole("link", { name: "View bag" }),
		).not.toBeInTheDocument();

		// No timer: the Added state remains, and clicking again adds another.
		await user.click(screen.getByRole("button", { name: "Added" }));

		expect(screen.getByTestId("bag-count")).toHaveTextContent("2");
		expect(
			screen.queryByText("Added Aurora Maxi Dress to your bag."),
		).not.toBeInTheDocument();
		expect(
			screen.queryByRole("link", { name: "View bag" }),
		).not.toBeInTheDocument();
	});

	it("resets to Add to bag when the selected variant changes", async () => {
		const user = userEvent.setup();
		const { rerender } = render(bar("v1"));

		await user.click(screen.getByRole("button", { name: "Add to bag" }));
		expect(screen.getByRole("button", { name: "Added" })).toBeInTheDocument();

		rerender(bar("v2"));

		expect(
			screen.getByRole("button", { name: "Add to bag" }),
		).toBeInTheDocument();
		expect(
			screen.queryByText("Added Aurora Maxi Dress to your bag."),
		).not.toBeInTheDocument();
		expect(screen.getByTestId("bag-count")).toHaveTextContent("1");
	});

	it("shows the product's default image in the bar at every size", () => {
		render(bar("v1", { imageUrl: "https://cdn.example.com/aurora.jpg" }));

		const image = screen.getByTestId("product-sticky-bar-image");
		expect(image).toHaveAttribute("src", "https://cdn.example.com/aurora.jpg");
		// Not hidden on mobile, unlike the previous sm-only thumbnail.
		expect(image.className).not.toMatch(/\bhidden\b/);
		expect(
			screen.queryByTestId("product-sticky-bar-image-fallback"),
		).not.toBeInTheDocument();
	});

	it("falls back to the item's captured image when no imageUrl is passed", () => {
		render(bar("v1", { itemImageUrl: "https://cdn.example.com/aurora.jpg" }));

		expect(screen.getByTestId("product-sticky-bar-image")).toHaveAttribute(
			"src",
			"https://cdn.example.com/aurora.jpg",
		);
	});

	it("shows the default placeholder when the product has no image", () => {
		render(bar("v1"));

		expect(
			screen.getByTestId("product-sticky-bar-image-fallback"),
		).toBeInTheDocument();
		expect(
			screen.getByRole("img", {
				name: "Aurora Maxi Dress image coming soon",
			}),
		).toBeInTheDocument();
		expect(
			screen.queryByTestId("product-sticky-bar-image"),
		).not.toBeInTheDocument();
	});
});
