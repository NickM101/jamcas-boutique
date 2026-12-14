import type { CartLine } from "./types";

/** The API accepts at most 50 units per variant line. */
export const MAX_LINE_QUANTITY = 50;

export type AddableVariant = Omit<CartLine, "quantity" | "heldQuantity"> & {
	heldQuantity?: number;
};

/**
 * Add a variant to the sale, merging with an existing line for the same
 * variant. The merged quantity never exceeds the stock the branch can sell
 * (available plus anything already held by a reservation being converted).
 */
export function addLine(
	lines: CartLine[],
	variant: AddableVariant,
	quantity: number,
): CartLine[] {
	const heldQuantity = variant.heldQuantity ?? 0;
	const requested = Math.max(1, Math.trunc(quantity));
	const existing = lines.find((line) => line.variantId === variant.variantId);
	const cap = Math.min(
		MAX_LINE_QUANTITY,
		Math.max(variant.available + heldQuantity, 1),
	);

	if (existing) {
		return lines.map((line) =>
			line.variantId === variant.variantId
				? { ...line, quantity: Math.min(line.quantity + requested, cap) }
				: line,
		);
	}

	return [
		...lines,
		{
			variantId: variant.variantId,
			sku: variant.sku,
			productName: variant.productName,
			size: variant.size,
			colour: variant.colour,
			unitPriceMinor: variant.unitPriceMinor,
			available: variant.available,
			heldQuantity,
			quantity: Math.min(requested, cap),
		},
	];
}

/** Set a line quantity, clamped to the API's per-line maximum. */
export function setLineQuantity(
	lines: CartLine[],
	variantId: string,
	quantity: number,
): CartLine[] {
	const whole = Number.isFinite(quantity) ? Math.trunc(quantity) : 1;
	const clamped = Math.min(Math.max(whole, 1), MAX_LINE_QUANTITY);
	return lines.map((line) =>
		line.variantId === variantId ? { ...line, quantity: clamped } : line,
	);
}

export function removeLine(lines: CartLine[], variantId: string): CartLine[] {
	return lines.filter((line) => line.variantId !== variantId);
}

/** Subtotal in integer minor units; never uses floating point. */
export function cartSubtotalMinor(lines: CartLine[]): number {
	return lines.reduce(
		(sum, line) => sum + line.unitPriceMinor * line.quantity,
		0,
	);
}

/** Total after the order-level discount, floored at zero. */
export function cartTotalMinor(
	lines: CartLine[],
	discountMinor: number,
): number {
	return Math.max(0, cartSubtotalMinor(lines) - discountMinor);
}

export function cartItemCount(lines: CartLine[]): number {
	return lines.reduce((sum, line) => sum + line.quantity, 0);
}

export function linesToInput(
	lines: CartLine[],
): Array<{ variantId: string; quantity: number }> {
	return lines.map((line) => ({
		variantId: line.variantId,
		quantity: line.quantity,
	}));
}
