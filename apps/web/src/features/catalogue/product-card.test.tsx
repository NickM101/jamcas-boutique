import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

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

describe("ProductCard", () => {
	it("shows the product name, style number and formatted KES price", () => {
		render(<ProductCard product={product} />);

		expect(screen.getByText("Aurora Maxi Dress")).toBeInTheDocument();
		expect(screen.getByText(/JB-DR-001/)).toBeInTheDocument();
		expect(screen.getByText("From KES 8,500")).toBeInTheDocument();
	});

	it("lists available sizes and colours", () => {
		render(<ProductCard product={product} />);

		expect(screen.getByText("Sizes: S · M")).toBeInTheDocument();
		expect(screen.getByText("Colours: Emerald")).toBeInTheDocument();
	});

	it("links to the product detail page by slug", () => {
		render(<ProductCard product={product} />);

		expect(
			screen.getByRole("link", { name: /Aurora Maxi Dress/ }),
		).toHaveAttribute("href", "/products/aurora-maxi-dress");
	});

	it("renders a labelled placeholder when the product has no image", () => {
		render(<ProductCard product={product} />);

		expect(
			screen.getByRole("img", { name: "Aurora Maxi Dress image coming soon" }),
		).toBeInTheDocument();
	});

	it("uses the image alt text when an image exists", () => {
		render(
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
