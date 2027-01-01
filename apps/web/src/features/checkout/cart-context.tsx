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

import type { AddToCartInput, CartItem } from "./types";

/**
 * Client-side shopping bag.
 *
 * Only variant-level, non-sensitive display data is stored in localStorage.
 * The cart hydrates after mount so server and first client render agree, and it
 * never writes before hydration (which would erase a stored bag with []).
 */

export const CART_STORAGE_KEY = "jamcas.cart.v1";
export const MAX_CART_QUANTITY = 50;

type CartContextValue = {
	items: CartItem[];
	/** False until the stored bag has been read on the client. */
	hydrated: boolean;
	itemCount: number;
	subtotalMinor: number;
	addItem: (input: AddToCartInput) => void;
	updateQuantity: (variantId: string, quantity: number) => void;
	removeItem: (variantId: string) => void;
	clearCart: () => void;
};

const CartContext = createContext<CartContextValue | null>(null);

function isCartItem(value: unknown): value is CartItem {
	if (!value || typeof value !== "object") {
		return false;
	}
	const item = value as Record<string, unknown>;
	return (
		typeof item.variantId === "string" &&
		item.variantId.length > 0 &&
		typeof item.quantity === "number" &&
		Number.isInteger(item.quantity) &&
		item.quantity > 0 &&
		item.quantity <= MAX_CART_QUANTITY &&
		typeof item.productName === "string" &&
		typeof item.sku === "string" &&
		(item.size === null || typeof item.size === "string") &&
		(item.colour === null || typeof item.colour === "string") &&
		typeof item.unitPriceMinor === "number" &&
		Number.isInteger(item.unitPriceMinor) &&
		item.unitPriceMinor >= 0 &&
		// Display fields are optional: older stored bags predate them.
		(item.slug === undefined ||
			item.slug === null ||
			typeof item.slug === "string") &&
		(item.imageUrl === undefined ||
			item.imageUrl === null ||
			typeof item.imageUrl === "string") &&
		(item.imageAlt === undefined ||
			item.imageAlt === null ||
			typeof item.imageAlt === "string")
	);
}

/**
 * Parse and validate a stored bag; malformed entries are dropped, not trusted.
 * Older stored bags may contain the same variant on several lines, so
 * duplicates are merged here before they ever reach the cart UI.
 */
export function parseStoredCart(raw: string | null): CartItem[] {
	if (!raw) {
		return [];
	}
	try {
		const parsed: unknown = JSON.parse(raw);
		if (!Array.isArray(parsed)) {
			return [];
		}
		const merged = new Map<string, CartItem>();
		for (const item of parsed.filter(isCartItem)) {
			const existing = merged.get(item.variantId);
			merged.set(
				item.variantId,
				existing
					? {
							...item,
							quantity: clampQuantity(existing.quantity + item.quantity),
						}
					: item,
			);
		}
		return [...merged.values()];
	} catch {
		return [];
	}
}

function clampQuantity(quantity: number): number {
	if (!Number.isFinite(quantity)) {
		return 1;
	}
	return Math.min(Math.max(Math.trunc(quantity), 1), MAX_CART_QUANTITY);
}

function readStoredCart(): CartItem[] {
	try {
		return parseStoredCart(localStorage.getItem(CART_STORAGE_KEY));
	} catch {
		return [];
	}
}

export function CartProvider({ children }: { children: ReactNode }) {
	const [items, setItems] = useState<CartItem[]>([]);
	const [hydrated, setHydrated] = useState(false);

	useEffect(() => {
		setItems(readStoredCart());
		setHydrated(true);

		function onStorage(event: StorageEvent) {
			if (event.key === CART_STORAGE_KEY) {
				setItems(parseStoredCart(event.newValue));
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
			localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(items));
		} catch {
			// The bag still works in memory if storage is unavailable.
		}
	}, [items, hydrated]);

	const addItem = useCallback((input: AddToCartInput) => {
		const quantity = clampQuantity(input.quantity ?? 1);
		setItems((current) => {
			const existing = current.find(
				(item) => item.variantId === input.variantId,
			);
			if (existing) {
				return current.map((item) =>
					item.variantId === input.variantId
						? {
								...item,
								quantity: clampQuantity(item.quantity + quantity),
							}
						: item,
				);
			}
			return [...current, { ...input, quantity }];
		});
	}, []);

	const updateQuantity = useCallback((variantId: string, quantity: number) => {
		setItems((current) =>
			current.map((item) =>
				item.variantId === variantId
					? { ...item, quantity: clampQuantity(quantity) }
					: item,
			),
		);
	}, []);

	const removeItem = useCallback((variantId: string) => {
		setItems((current) =>
			current.filter((item) => item.variantId !== variantId),
		);
	}, []);

	const clearCart = useCallback(() => setItems([]), []);

	const value = useMemo<CartContextValue>(() => {
		const itemCount = items.reduce((sum, item) => sum + item.quantity, 0);
		const subtotalMinor = items.reduce(
			(sum, item) => sum + item.unitPriceMinor * item.quantity,
			0,
		);

		return {
			items,
			hydrated,
			itemCount,
			subtotalMinor,
			addItem,
			updateQuantity,
			removeItem,
			clearCart,
		};
	}, [items, hydrated, addItem, updateQuantity, removeItem, clearCart]);

	return <CartContext value={value}>{children}</CartContext>;
}

export function useCart(): CartContextValue {
	const context = useContext(CartContext);
	if (!context) {
		throw new Error("useCart must be used within a CartProvider");
	}
	return context;
}
