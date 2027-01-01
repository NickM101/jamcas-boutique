"use client";

import { buttonVariants } from "@jamcas-boutique/ui/components/button";
import {
	Empty,
	EmptyContent,
	EmptyDescription,
	EmptyHeader,
	EmptyMedia,
	EmptyTitle,
} from "@jamcas-boutique/ui/components/empty";
import Link from "next/link";

import { EmptyIllustration } from "@/components/store/empty-illustration";
import {
	ProductCard,
	type ProductCardData,
} from "@/features/catalogue/product-card";

import { useWishlist, type WishlistItem } from "./wishlist-context";

/**
 * Adapt a saved wishlist snapshot to the catalogue card. The snapshot only
 * carries display fields, so the card renders from those alone: primary
 * image, name, price and the (saved) heart, which removes the piece.
 */
function wishlistCardData(item: WishlistItem): ProductCardData {
	return {
		name: item.name,
		styleNumber: "",
		slug: item.slug,
		basePriceMinor: item.priceMinor,
		category: { name: "" },
		images: item.imageUrl
			? [
					{
						secureUrl: item.imageUrl,
						altText: item.imageAlt,
						isPrimary: true,
					},
				]
			: [],
		variants: [],
	};
}

export function WishlistView() {
	const { items, hydrated } = useWishlist();

	if (!hydrated) {
		return (
			<div
				role="status"
				aria-busy="true"
				className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4"
			>
				<span className="sr-only">Loading wishlist</span>
				{[0, 1, 2, 3].map((index) => (
					<div key={index} className="animate-pulse">
						<div className="bg-muted aspect-3/4 w-full" />
						<div className="space-y-2 pt-2.5">
							<div className="bg-muted h-4 w-3/4" />
							<div className="bg-muted h-3 w-1/3" />
						</div>
					</div>
				))}
			</div>
		);
	}

	if (items.length === 0) {
		return (
			<Empty className="border">
				<EmptyHeader>
					<EmptyMedia>
						<EmptyIllustration kind="wishlist" />
					</EmptyMedia>
					<EmptyTitle>Nothing saved yet</EmptyTitle>
					<EmptyDescription>
						Tap the heart on any piece to keep it here for later.
					</EmptyDescription>
				</EmptyHeader>
				<EmptyContent>
					<Link
						href="/shop"
						className={buttonVariants({ className: "min-h-11" })}
					>
						Browse the collection
					</Link>
				</EmptyContent>
			</Empty>
		);
	}

	return (
		<div className="space-y-4">
			<p className="text-muted-foreground text-sm" aria-live="polite">
				{items.length} {items.length === 1 ? "saved piece" : "saved pieces"} ·
				Saved on this device until you remove them.
			</p>
			<div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
				{items.map((item) => (
					<ProductCard key={item.slug} product={wishlistCardData(item)} />
				))}
			</div>
		</div>
	);
}
