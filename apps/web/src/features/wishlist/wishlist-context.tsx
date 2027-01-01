"use client";

import {
	createContext,
	type ReactNode,
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useState,
} from "react";

/**
 * Client-side wishlist.
 *
 * Only product display data is stored in localStorage. Like the cart, the
 * wishlist hydrates after mount so the server and first client render agree,
 * and it never writes before hydration (which would erase saved items).
 */

export const WISHLIST_STORAGE_KEY = "jamcas.wishlist.v1";
export const MAX_WISHLIST_ITEMS = 100;

export type WishlistItem = {
	slug: string;
	name: string;
	imageUrl: string | null;
	imageAlt: string | null;
	priceMinor: number | null;
};

type WishlistContextValue = {
	items: WishlistItem[];
	/** False until the stored wishlist has been read on the client. */
	hydrated: boolean;
	count: number;
	hasItem: (slug: string) => boolean;
	toggleItem: (item: WishlistItem) => void;
	removeItem: (slug: string) => void;
	clearWishlist: () => void;
};

const WishlistContext = createContext<WishlistContextValue | null>(null);

function isWishlistItem(value: unknown): value is WishlistItem {
	if (!value || typeof value !== "object") {
		return false;
	}
	const item = value as Record<string, unknown>;
	return (
		typeof item.slug === "string" &&
		item.slug.length > 0 &&
		typeof item.name === "string" &&
		item.name.length > 0 &&
		(item.imageUrl === null || typeof item.imageUrl === "string") &&
		(item.imageAlt === null || typeof item.imageAlt === "string") &&
		(item.priceMinor === null ||
			(typeof item.priceMinor === "number" &&
				Number.isInteger(item.priceMinor) &&
				item.priceMinor >= 0))
	);
}

/** Parse and validate a stored wishlist; malformed entries are dropped. */
export function parseStoredWishlist(raw: string | null): WishlistItem[] {
	if (!raw) {
		return [];
	}
	try {
		const parsed: unknown = JSON.parse(raw);
		if (!Array.isArray(parsed)) {
			return [];
		}
		const seen = new Set<string>();
		return parsed.filter(isWishlistItem).filter((item) => {
			if (seen.has(item.slug)) {
				return false;
			}
			seen.add(item.slug);
			return true;
		});
	} catch {
		return [];
	}
}

function readStoredWishlist(): WishlistItem[] {
	try {
		return parseStoredWishlist(localStorage.getItem(WISHLIST_STORAGE_KEY));
	} catch {
		return [];
	}
}

export function WishlistProvider({ children }: { children: ReactNode }) {
	const [items, setItems] = useState<WishlistItem[]>([]);
	const [hydrated, setHydrated] = useState(false);

	useEffect(() => {
		setItems(readStoredWishlist());
		setHydrated(true);

		function onStorage(event: StorageEvent) {
			if (event.key === WISHLIST_STORAGE_KEY) {
				setItems(parseStoredWishlist(event.newValue));
			}
		}
		window.addEventListener("storage", onStorage);
		return () => window.removeEventListener("storage", onStorage);
	}, []);

	useEffect(() => {
		if (!hydrated) {
			return;
		}
		try {
			localStorage.setItem(WISHLIST_STORAGE_KEY, JSON.stringify(items));
		} catch {
			// The wishlist still works in memory if storage is unavailable.
		}
	}, [items, hydrated]);

	const toggleItem = useCallback((item: WishlistItem) => {
		setItems((current) => {
			if (current.some((entry) => entry.slug === item.slug)) {
				return current.filter((entry) => entry.slug !== item.slug);
			}
			if (current.length >= MAX_WISHLIST_ITEMS) {
				return current;
			}
			return [...current, item];
		});
	}, []);

	const removeItem = useCallback((slug: string) => {
		setItems((current) => current.filter((item) => item.slug !== slug));
	}, []);

	const clearWishlist = useCallback(() => setItems([]), []);

	const value = useMemo<WishlistContextValue>(() => {
		const slugs = new Set(items.map((item) => item.slug));
		return {
			items,
			hydrated,
			count: items.length,
			hasItem: (slug: string) => slugs.has(slug),
			toggleItem,
			removeItem,
			clearWishlist,
		};
	}, [items, hydrated, toggleItem, removeItem, clearWishlist]);

	return <WishlistContext value={value}>{children}</WishlistContext>;
}

export function useWishlist(): WishlistContextValue {
	const context = useContext(WishlistContext);
	if (!context) {
		throw new Error("useWishlist must be used within a WishlistProvider");
	}
	return context;
}
