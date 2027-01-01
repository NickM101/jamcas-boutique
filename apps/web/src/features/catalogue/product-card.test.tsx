import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

import { WishlistProvider } from "@/features/wishlist/wishlist-context";

import { ProductCard, type ProductCardData } from "./product-card";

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

const product: ProductCardData = {
	name: "Aurora Maxi Dress",
	styleNumber: "JB-DR-001",
	slug: "aurora-maxi-dress",
	basePriceMinor: 850_000,
	category: { name: "Dresses" },
	images: [],
	variants: [
		{ size: "S", colour: "Emerald", active: true, priceOverrideMinor: null },
		{ size: "M", colour: "Emerald", active: true, priceOverrideMinor: 900_000 },
	],
};

function renderCard(card: ReactNode) {
	return render(<WishlistProvider>{card}</WishlistProvider>);
}

describe("ProductCard", () => {
	it("shows the product name and formatted KES price", () => {
		renderCard(<ProductCard product={product} />);

		expect(screen.getByText("Aurora Maxi Dress")).toBeInTheDocument();
		expect(screen.getByText("From KES 8,500")).toBeInTheDocument();
	});

	it("omits the price when no price is known", () => {
		renderCard(
			<ProductCard
				product={{ ...product, basePriceMinor: null, variants: [] }}
			/>,
		);

		expect(screen.getByText("Aurora Maxi Dress")).toBeInTheDocument();
		expect(screen.queryByText(/KES/)).not.toBeInTheDocument();
		expect(screen.queryByText("Price unavailable")).not.toBeInTheDocument();
	});

	it("keeps the style number out of the resting card", () => {
		renderCard(<ProductCard product={product} />);

		expect(screen.queryByText(/JB-DR-001/)).not.toBeInTheDocument();
	});

	it("reveals sizes and colour swatches in the hover layer", () => {
		renderCard(<ProductCard product={product} />);

		expect(screen.getByText("S")).toBeInTheDocument();
		expect(screen.getByText("M")).toBeInTheDocument();
		expect(screen.getByRole("img", { name: "Emerald" })).toBeInTheDocument();
	});

	it("links to the product detail page by slug", () => {
		renderCard(<ProductCard product={product} />);

		expect(
			screen.getByRole("link", { name: "Aurora Maxi Dress" }),
		).toHaveAttribute("href", "/products/aurora-maxi-dress");
	});

	it("renders a labelled placeholder when the product has no image", () => {
		renderCard(<ProductCard product={product} />);

		expect(
			screen.getByRole("img", { name: "Aurora Maxi Dress image coming soon" }),
		).toBeInTheDocument();
	});

	it("uses the image alt text when an image exists", () => {
		renderCard(
			<ProductCard
				product={{
					...product,
					images: [
						{
							secureUrl: "https://example.com/aurora.jpg",
							altText: "Emerald maxi dress",
							isPrimary: true,
						},
					],
				}}
			/>,
		);

		expect(
			screen.getByRole("img", { name: "Emerald maxi dress" }),
		).toHaveAttribute("src", "https://example.com/aurora.jpg");
	});
});
