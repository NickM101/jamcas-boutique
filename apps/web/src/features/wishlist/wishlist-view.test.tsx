import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
	WISHLIST_STORAGE_KEY,
	type WishlistItem,
	WishlistProvider,
} from "./wishlist-context";
import { WishlistView } from "./wishlist-view";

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

const dress: WishlistItem = {
	slug: "aurora-maxi-dress",
	name: "Aurora Maxi Dress",
	imageUrl: "https://example.com/aurora.jpg",
	imageAlt: "Emerald maxi dress",
	priceMinor: 850_000,
};

const top: WishlistItem = {
	slug: "silk-camisole",
	name: "Silk Camisole",
	imageUrl: null,
	imageAlt: null,
	priceMinor: null,
};

function renderWishlist(items: WishlistItem[]) {
	localStorage.setItem(WISHLIST_STORAGE_KEY, JSON.stringify(items));
	return render(
		<WishlistProvider>
			<WishlistView />
		</WishlistProvider>,
	);
}

describe("WishlistView", () => {
	beforeEach(() => {
		localStorage.clear();
	});

	it("renders saved pieces as catalogue product cards", async () => {
		renderWishlist([dress, top]);

		expect(await screen.findAllByTestId("product-card")).toHaveLength(2);
		expect(screen.getByText(/2 saved pieces/)).toBeInTheDocument();

		// Card style: full photo linking to the piece, name and price below,
		// saved heart beside the name — no list row or "View piece" link.
		expect(
			screen.getByRole("link", { name: "View Aurora Maxi Dress" }),
		).toHaveAttribute("href", "/products/aurora-maxi-dress");
		expect(
			screen.getByRole("img", { name: "Emerald maxi dress" }),
		).toHaveAttribute("src", "https://example.com/aurora.jpg");
		expect(screen.getByText("KES 8,500")).toBeInTheDocument();
		expect(screen.queryByText("View piece")).not.toBeInTheDocument();

		const removeDress = screen.getByRole("button", {
			name: "Remove Aurora Maxi Dress from wishlist",
		});
		expect(removeDress).toHaveAttribute("aria-pressed", "true");
	});

	it("uses the card placeholder and omits the price when none was saved", async () => {
		renderWishlist([top]);

		expect(
			await screen.findByRole("img", {
				name: "Silk Camisole image coming soon",
			}),
		).toBeInTheDocument();
		expect(screen.queryByText(/KES/)).not.toBeInTheDocument();
		expect(screen.queryByText("Price unavailable")).not.toBeInTheDocument();
	});

	it("removing via the card heart empties the wishlist", async () => {
		const user = userEvent.setup();
		renderWishlist([dress]);

		await user.click(
			await screen.findByRole("button", {
				name: "Remove Aurora Maxi Dress from wishlist",
			}),
		);

		expect(screen.queryByTestId("product-card")).not.toBeInTheDocument();
		expect(screen.getByText("Nothing saved yet")).toBeInTheDocument();
		expect(
			JSON.parse(localStorage.getItem(WISHLIST_STORAGE_KEY) ?? "[]"),
		).toEqual([]);
	});

	it("shows the empty state when nothing is saved", async () => {
		renderWishlist([]);

		expect(await screen.findByText("Nothing saved yet")).toBeInTheDocument();
		expect(
			screen.getByTestId("empty-illustration-wishlist"),
		).toBeInTheDocument();
		expect(
			screen.getByRole("link", { name: "Browse the collection" }),
		).toHaveAttribute("href", "/shop");
		expect(screen.queryByTestId("product-card")).not.toBeInTheDocument();
	});
});
