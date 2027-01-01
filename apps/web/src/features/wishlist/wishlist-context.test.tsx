import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it } from "vitest";

import {
	MAX_WISHLIST_ITEMS,
	parseStoredWishlist,
	useWishlist,
	WISHLIST_STORAGE_KEY,
	type WishlistItem,
	WishlistProvider,
} from "./wishlist-context";

const dress: WishlistItem = {
	slug: "aurora-maxi-dress",
	name: "Aurora Maxi Dress",
	imageUrl: null,
	imageAlt: null,
	priceMinor: 850_000,
};

const top: WishlistItem = {
	...dress,
	slug: "silk-camisole",
	name: "Silk Camisole",
	priceMinor: null,
};

function wrapper({ children }: { children: ReactNode }) {
	return <WishlistProvider>{children}</WishlistProvider>;
}

describe("wishlist", () => {
	beforeEach(() => {
		localStorage.clear();
	});

	it("parses stored items and drops malformed entries", () => {
		const parsed = parseStoredWishlist(
			JSON.stringify([
				dress,
				{ slug: "" },
				null,
				"not-an-item",
				{ ...top, priceMinor: -1 },
				{ ...dress, name: "Duplicate slug" },
			]),
		);

		expect(parsed).toEqual([dress]);
	});

	it("returns an empty list for malformed JSON", () => {
		expect(parseStoredWishlist("{not json")).toEqual([]);
		expect(parseStoredWishlist(null)).toEqual([]);
	});

	it("toggles an item on and off", () => {
		const { result } = renderHook(() => useWishlist(), { wrapper });

		act(() => result.current.toggleItem(dress));
		expect(result.current.items).toEqual([dress]);
		expect(result.current.hasItem(dress.slug)).toBe(true);

		act(() => result.current.toggleItem(dress));
		expect(result.current.items).toEqual([]);
		expect(result.current.hasItem(dress.slug)).toBe(false);
	});

	it("persists items to localStorage", () => {
		const { result } = renderHook(() => useWishlist(), { wrapper });

		act(() => result.current.toggleItem(dress));

		expect(
			JSON.parse(localStorage.getItem(WISHLIST_STORAGE_KEY) ?? "[]"),
		).toEqual([dress]);
	});

	it("caps the wishlist at the maximum size", () => {
		const { result } = renderHook(() => useWishlist(), { wrapper });

		act(() => {
			for (let index = 0; index < MAX_WISHLIST_ITEMS + 5; index++) {
				result.current.toggleItem({
					...dress,
					slug: `dress-${index}`,
					name: `Dress ${index}`,
				});
			}
		});

		expect(result.current.count).toBe(MAX_WISHLIST_ITEMS);
	});
});
