"use client";

import { Button, buttonVariants } from "@jamcas-boutique/ui/components/button";
import { Label } from "@jamcas-boutique/ui/components/label";
import Link from "next/link";
import { useState } from "react";

import { useCart } from "./cart-context";
import { formatMoneyMinor, formatVariant } from "./format";
import type { CartItem } from "./types";

type AddToBagProps = {
	variant: Omit<CartItem, "quantity">;
	maxQuantity?: number;
};

/**
 * Quantity stepper + add action on the product detail page.
 *
 * Stock is checked at checkout inside the API transaction; this component only
 * captures the selected variant and a small quantity.
 */
export function AddToBag({ variant, maxQuantity = 10 }: AddToBagProps) {
	const cart = useCart();
	const [quantity, setQuantity] = useState(1);
	const [added, setAdded] = useState(false);

	const canDecrease = quantity > 1;
	const canIncrease = quantity < maxQuantity;

	function add() {
		cart.addItem({ ...variant, quantity });
		setAdded(true);
	}

	return (
		<div className="space-y-3 border p-3">
			<div className="flex flex-wrap items-center justify-between gap-2">
				<div className="space-y-0.5">
					<p className="text-sm font-medium">{variant.productName}</p>
					<p className="text-muted-foreground text-xs">
						{formatVariant(variant.size, variant.colour)} · {variant.sku}
					</p>
					<p className="text-sm">{formatMoneyMinor(variant.unitPriceMinor)}</p>
				</div>
				<div className="flex items-center gap-2">
					<Label
						htmlFor={`add-to-bag-quantity-${variant.variantId}`}
						className="sr-only"
					>
						Quantity
					</Label>
					<div className="flex items-center border">
						<Button
							type="button"
							variant="ghost"
							size="icon"
							className="size-11"
							aria-label="Decrease quantity"
							disabled={!canDecrease}
							onClick={() => setQuantity((value) => Math.max(1, value - 1))}
						>
							−
						</Button>
						<output
							id={`add-to-bag-quantity-${variant.variantId}`}
							aria-live="polite"
							className="min-w-8 text-center text-sm"
						>
							{quantity}
						</output>
						<Button
							type="button"
							variant="ghost"
							size="icon"
							className="size-11"
							aria-label="Increase quantity"
							disabled={!canIncrease}
							onClick={() =>
								setQuantity((value) => Math.min(maxQuantity, value + 1))
							}
						>
							+
						</Button>
					</div>
				</div>
			</div>

			<Button type="button" size="lg" className="min-h-11 w-full" onClick={add}>
				Add to bag
			</Button>

			{added ? (
				<div
					role="status"
					className="flex flex-wrap items-center justify-between gap-2 text-sm"
				>
					<span>
						Added {quantity} × {variant.productName} to your bag.
					</span>
					<Link
						href="/cart"
						className={buttonVariants({ variant: "outline", size: "sm" })}
					>
						View bag
					</Link>
				</div>
			) : null}
		</div>
	);
}
