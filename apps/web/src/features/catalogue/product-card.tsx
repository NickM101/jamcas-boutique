import {
	Card,
	CardContent,
	CardHeader,
	CardTitle,
} from "@jamcas-boutique/ui/components/card";
import Link from "next/link";

import { ProductImage } from "@/components/store/product-image";
import { primaryImage, uniqueColours, uniqueSizes } from "@/lib/catalogue";
import { formatKes } from "@/lib/money";
import { productPath } from "@/lib/product-url";

export type ProductCardData = {
	name: string;
	styleNumber: string;
	slug: string;
	basePriceMinor: number;
	category: { name: string };
	images: { secureUrl: string; altText: string | null; isPrimary: boolean }[];
	variants: {
		size: string | null;
		colour: string | null;
		active: boolean;
		priceOverrideMinor: number | null;
	}[];
};

export function ProductCard({ product }: { product: ProductCardData }) {
	const image = primaryImage(product.images);
	const sizes = uniqueSizes(product.variants);
	const colours = uniqueColours(product.variants);
	const overridePrices = product.variants.flatMap((variant) =>
		variant.active && variant.priceOverrideMinor !== null
			? [variant.priceOverrideMinor]
			: [],
	);
	const lowestPrice = Math.min(product.basePriceMinor, ...overridePrices);
	const hasPriceRange = overridePrices.some(
		(price) => price !== product.basePriceMinor,
	);

	return (
		<Link
			href={productPath(product.slug)}
			data-testid="product-card"
			className="focus-visible:ring-ring group block h-full focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
		>
			<Card className="h-full gap-0 transition-shadow group-hover:shadow-md">
				<ProductImage image={image} name={product.name} />
				<CardHeader className="gap-1 pt-3">
					<CardTitle className="text-sm leading-snug">{product.name}</CardTitle>
					<p className="text-muted-foreground text-xs">
						{product.styleNumber} · {product.category.name}
					</p>
				</CardHeader>
				<CardContent className="mt-auto space-y-1 pt-2 pb-3">
					<p className="text-sm font-medium">
						{hasPriceRange
							? `From ${formatKes(lowestPrice)}`
							: formatKes(product.basePriceMinor)}
					</p>
					{sizes.length > 0 && (
						<p className="text-muted-foreground text-xs">
							Sizes: {sizes.join(" · ")}
						</p>
					)}
					{colours.length > 0 && (
						<p className="text-muted-foreground text-xs">
							Colours: {colours.join(" · ")}
						</p>
					)}
				</CardContent>
			</Card>
		</Link>
	);
}
