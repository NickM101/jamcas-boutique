import Link from "next/link";

import { ProductImage } from "@/components/store/product-image";
import { WishlistButton } from "@/features/wishlist/wishlist-button";
import { primaryImage, uniqueColours, uniqueSizes } from "@/lib/catalogue";
import { colourSwatch } from "@/lib/colour";
import { formatKes } from "@/lib/money";
import { productPath } from "@/lib/product-url";

export type ProductCardData = {
	name: string;
	styleNumber: string;
	slug: string;
	/** Null for saved snapshots (e.g. wishlist) that captured no price. */
	basePriceMinor: number | null;
	category: { name: string };
	images: { secureUrl: string; altText: string | null; isPrimary: boolean }[];
	variants: {
		size: string | null;
		colour: string | null;
		active: boolean;
		priceOverrideMinor: number | null;
	}[];
};

/** Sizes that read as extended/plus sizing on the storefront. */
const PLUS_SIZE = /^(XL|XXL|XXXL|[2-6]XL|1X|2X|3X|4X|PLUS)$/i;

/**
 * Storefront card: photo, name, price and colour swatches at rest; available
 * sizes slide up over the photo on hover or keyboard focus. The wishlist heart
 * sits beside the name rather than on the photo.
 */
export function ProductCard({ product }: { product: ProductCardData }) {
	const image = primaryImage(product.images);
	const sizes = uniqueSizes(product.variants);
	const colours = uniqueColours(product.variants);
	const overridePrices = product.variants.flatMap((variant) =>
		variant.active && variant.priceOverrideMinor !== null
			? [variant.priceOverrideMinor]
			: [],
	);
	const knownPrices = [
		...(product.basePriceMinor !== null ? [product.basePriceMinor] : []),
		...overridePrices,
	];
	const lowestPrice = knownPrices.length > 0 ? Math.min(...knownPrices) : null;
	const hasPriceRange =
		product.basePriceMinor !== null &&
		overridePrices.some((price) => price !== product.basePriceMinor);
	const plusAvailable = sizes.some((size) => PLUS_SIZE.test(size.trim()));
	const href = productPath(product.slug);

	return (
		<div
			data-testid="product-card"
			className="group relative flex h-full flex-col"
		>
			<Link
				href={href}
				aria-label={`View ${product.name}`}
				className="bg-muted focus-visible:ring-ring block overflow-hidden focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
			>
				<div className="relative overflow-hidden">
					<ProductImage
						image={image}
						name={product.name}
						className="transition-transform duration-500 ease-out group-hover:scale-[1.03]"
					/>
					{plusAvailable && (
						<span className="bg-background/95 text-foreground absolute bottom-2 left-2 z-10 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide uppercase">
							Plus available
						</span>
					)}
					{sizes.length > 0 && (
						<div className="bg-background/95 pointer-events-none absolute inset-x-0 bottom-0 z-20 flex translate-y-full flex-wrap items-center justify-center gap-x-3 gap-y-1 px-3 py-2.5 opacity-0 transition-all duration-300 group-focus-within:translate-y-0 group-focus-within:opacity-100 group-hover:translate-y-0 group-hover:opacity-100">
							{sizes.map((size) => (
								<span
									key={size}
									className="text-[11px] font-medium tracking-wide"
								>
									{size}
								</span>
							))}
						</div>
					)}
				</div>
			</Link>

			<div className="flex flex-1 flex-col pt-2.5">
				<div className="flex items-start justify-between gap-2">
					<h3 className="text-sm leading-snug font-medium">
						<Link
							href={href}
							className="focus-visible:ring-ring rounded-sm hover:underline focus-visible:ring-2 focus-visible:outline-none"
						>
							{product.name}
						</Link>
					</h3>
					<WishlistButton
						className="-mt-1.5 size-8 shrink-0 border-0 bg-transparent shadow-none backdrop-blur-none hover:bg-transparent"
						item={{
							slug: product.slug,
							name: product.name,
							imageUrl: image?.secureUrl ?? null,
							imageAlt: image?.altText ?? null,
							priceMinor: lowestPrice,
						}}
					/>
				</div>
				{lowestPrice !== null && (
					<p className="text-muted-foreground text-sm">
						{hasPriceRange
							? `From ${formatKes(lowestPrice)}`
							: formatKes(lowestPrice)}
					</p>
				)}
				{colours.length > 0 && (
					<div className="mt-1.5 flex flex-wrap items-center gap-1.5">
						{colours.map((colour) => (
							<span
								key={colour}
								role="img"
								aria-label={colour}
								className="ring-foreground/15 size-3 rounded-[2px] ring-1"
								style={{ backgroundColor: colourSwatch(colour) }}
							/>
						))}
					</div>
				)}
			</div>
		</div>
	);
}
