"use client";

import { cn } from "@jamcas-boutique/ui/lib/utils";
import { Heart } from "lucide-react";

import { useWishlist, type WishlistItem } from "./wishlist-context";

export function WishlistButton({
	item,
	className,
}: {
	item: WishlistItem;
	className?: string;
}) {
	const { hasItem, toggleItem, hydrated } = useWishlist();
	const saved = hydrated && hasItem(item.slug);

	return (
		<button
			type="button"
			aria-label={
				saved
					? `Remove ${item.name} from wishlist`
					: `Save ${item.name} to wishlist`
			}
			aria-pressed={saved}
			onClick={(event) => {
				event.preventDefault();
				event.stopPropagation();
				toggleItem(item);
			}}
			className={cn(
				"border-border/60 bg-background/85 text-foreground hover:bg-secondary hover:text-primary focus-visible:ring-ring inline-flex size-9 items-center justify-center rounded-full border shadow-sm backdrop-blur transition-colors focus-visible:ring-2 focus-visible:outline-none",
				saved && "border-primary/30 bg-primary/10 text-primary",
				className,
			)}
		>
			<Heart
				aria-hidden="true"
				className="size-4"
				fill={saved ? "currentColor" : "none"}
			/>
		</button>
	);
}
