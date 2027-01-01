"use client";

import { Button } from "@jamcas-boutique/ui/components/button";
import { Check, Heart, Shirt } from "lucide-react";
import { useState } from "react";
import { flyToBag } from "@/features/checkout/add-to-bag";
import { useCart } from "@/features/checkout/cart-context";
import type { CartItem } from "@/features/checkout/types";
import {
	useWishlist,
	type WishlistItem,
} from "@/features/wishlist/wishlist-context";
import { colourSwatch } from "@/lib/colour";
import { formatKes } from "@/lib/money";

type ProductStickyBarProps = {
	visible: boolean;
	item: WishlistItem;
	variant: Omit<CartItem, "quantity"> | null;
	imageUrl?: string | null;
	colour?: string | null;
};

/**
 * Quick-buy bar that slides up once the main add-to-bag controls scroll out
 * of view. It mirrors the same cart and wishlist actions in one solid bar,
 * led by the product's default (primary) image — or the shared placeholder
 * when the product has no photo yet.
 *
 * Clicking swaps the button to "Added" for as long as that variant is
 * selected, but this bar deliberately omits the confirmation row
 * ("Added … to your bag." + View bag): that feedback lives only in the main
 * add-to-bag controls above, so the sticky bar stays a single compact row.
 */
export function ProductStickyBar({
	visible,
	item,
	variant,
	imageUrl,
	colour,
}: ProductStickyBarProps) {
	const cart = useCart();
	const { hasItem, toggleItem, hydrated } = useWishlist();
	const [addedVariantId, setAddedVariantId] = useState<string | null>(null);
	const saved = hydrated && hasItem(item.slug);
	const added = variant !== null && addedVariantId === variant.variantId;
	// The product's default image: the caller's primary image, falling back
	// to the wishlist item's captured photo (the same primary image).
	const displayImageUrl = imageUrl ?? item.imageUrl ?? null;

	if (!visible || !variant) {
		return null;
	}

	function add(event: React.MouseEvent<HTMLButtonElement>) {
		if (!variant) {
			return;
		}
		cart.addItem({ ...variant, quantity: 1 });
		flyToBag(event.currentTarget, displayImageUrl);
		setAddedVariantId(variant.variantId);
	}

	return (
		<section
			aria-label="Quick add"
			className="bg-foreground text-background animate-in slide-in-from-bottom-4 fixed inset-x-0 bottom-0 z-40 border-t border-white/10 duration-300 ease-out"
		>
			<div className="mx-auto flex w-full max-w-[1600px] items-center gap-3 px-3 py-2.5 sm:px-6">
				{displayImageUrl ? (
					// biome-ignore lint/performance/noImgElement: catalogue images come from the API/CDN.
					<img
						src={displayImageUrl}
						alt=""
						data-testid="product-sticky-bar-image"
						className="size-11 shrink-0 object-cover"
					/>
				) : (
					// Same deliberate fallback as ProductImage, sized for the bar.
					<div
						role="img"
						aria-label={`${item.name} image coming soon`}
						data-testid="product-sticky-bar-image-fallback"
						className="bg-muted text-muted-foreground flex size-11 shrink-0 items-center justify-center"
					>
						<Shirt aria-hidden="true" className="size-5" />
					</div>
				)}

				<div className="min-w-0 flex-1">
					<p className="truncate text-sm font-medium">{item.name}</p>
					<p className="text-background/75 flex items-center gap-1.5 text-xs">
						{formatKes(item.priceMinor ?? 0)}
						{colour ? (
							<>
								<span aria-hidden="true">·</span>
								<span
									role="img"
									aria-label={colour}
									className="ring-background/40 inline-block size-2.5 rounded-full ring-1"
									style={{ backgroundColor: colourSwatch(colour) }}
								/>
							</>
						) : null}
					</p>
				</div>

				<button
					type="button"
					aria-label={
						saved
							? `Remove ${item.name} from wishlist`
							: `Save ${item.name} to wishlist`
					}
					aria-pressed={saved}
					onClick={() => toggleItem(item)}
					className="focus-visible:ring-background hover:bg-background/10 inline-flex size-11 shrink-0 items-center justify-center rounded-full transition-colors focus-visible:ring-2 focus-visible:outline-none"
				>
					<Heart
						aria-hidden="true"
						className="size-5"
						fill={saved ? "currentColor" : "none"}
					/>
				</button>

				<Button
					type="button"
					className="bg-background text-foreground hover:bg-background/90 min-h-11 min-w-24"
					onClick={add}
				>
					{added ? (
						<>
							<Check aria-hidden="true" className="animate-check-pop" />
							Added
						</>
					) : (
						"Add to bag"
					)}
				</Button>
			</div>
		</section>
	);
}
