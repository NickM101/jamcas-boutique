import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ProductCardData } from "@/features/catalogue/product-card";
import { WishlistProvider } from "@/features/wishlist/wishlist-context";

import { BagRecommendations } from "./bag-recommendations";
import { CART_STORAGE_KEY, CartProvider } from "./cart-context";

const { useQuery } = vi.hoisted(() => ({ useQuery: vi.fn() }));

vi.mock("@tanstack/react-query", () => ({ useQuery }));

vi.mock("@/utils/trpc", () => ({
	useTRPC: () => ({
		catalogue: { listProducts: { queryOptions: () => ({}) } },
	}),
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

function product(slug: string, name: string): ProductCardData & { id: string } {
	return {
		id: slug,
		name,
		styleNumber: slug.toUpperCase(),
		slug,
		basePriceMinor: 500_000,
		category: { name: "Dresses" },
		images: [],
		variants: [],
	};
}

const dress = {
	variantId: "v1",
	quantity: 1,
	productName: "Aurora Maxi Dress",
	sku: "JB-DR-001-S-EMR",
	size: "S",
	colour: "Emerald",
	unitPriceMinor: 850_000,
	slug: "aurora-maxi-dress",
	imageUrl: null,
	imageAlt: null,
};

function renderRecommendations() {
	return render(
		<CartProvider>
			<WishlistProvider>
				<BagRecommendations />
			</WishlistProvider>
		</CartProvider>,
	);
}

describe("BagRecommendations", () => {
	beforeEach(() => {
		localStorage.clear();
		useQuery.mockReturnValue({
			data: [
				product("aurora-maxi-dress", "Aurora Maxi Dress"),
				product("satin-slip-skirt", "Satin Slip Skirt"),
			],
			isPending: false,
			isError: false,
		});
	});

	it("shows catalogue pieces that are not already in the bag", () => {
		localStorage.setItem(CART_STORAGE_KEY, JSON.stringify([dress]));
		renderRecommendations();

		expect(screen.getByText("May interest you")).toBeInTheDocument();
		expect(screen.getByText("Satin Slip Skirt")).toBeInTheDocument();
		expect(screen.queryByText("Aurora Maxi Dress")).not.toBeInTheDocument();
	});

	it("renders nothing for an empty bag", () => {
		renderRecommendations();

		expect(screen.queryByText("May interest you")).not.toBeInTheDocument();
	});

	it("renders nothing when the catalogue request fails", () => {
		useQuery.mockReturnValue({
			data: undefined,
			isPending: false,
			isError: true,
		});
		localStorage.setItem(CART_STORAGE_KEY, JSON.stringify([dress]));
		renderRecommendations();

		expect(screen.queryByText("May interest you")).not.toBeInTheDocument();
	});

	it("scroll controls do not throw where scrollBy is unavailable", async () => {
		const user = userEvent.setup();
		localStorage.setItem(CART_STORAGE_KEY, JSON.stringify([dress]));
		renderRecommendations();

		await user.click(
			screen.getByRole("button", { name: "Show next recommended pieces" }),
		);

		expect(screen.getByText("Satin Slip Skirt")).toBeInTheDocument();
	});
});
