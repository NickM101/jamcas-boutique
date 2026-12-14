import { cn } from "@jamcas-boutique/ui/lib/utils";
import { Shirt } from "lucide-react";

type ProductImageProps = {
	image?: { secureUrl: string; altText: string | null } | null;
	name: string;
	className?: string;
};

/**
 * Product photo with a deliberate fallback. Seed and admin-created products
 * may not have images yet, so the storefront must never render a broken image.
 */
export function ProductImage({ image, name, className }: ProductImageProps) {
	if (!image) {
		return (
			<div
				role="img"
				aria-label={`${name} image coming soon`}
				className={cn(
					"bg-muted text-muted-foreground flex aspect-3/4 w-full items-center justify-center",
					className,
				)}
			>
				<Shirt aria-hidden="true" className="size-10" />
			</div>
		);
	}

	return (
		// biome-ignore lint/performance/noImgElement: catalogue images are served from the API/CDN, not the Next image pipeline.
		<img
			src={image.secureUrl}
			alt={image.altText ?? name}
			loading="lazy"
			className={cn("aspect-3/4 w-full object-cover", className)}
		/>
	);
}
