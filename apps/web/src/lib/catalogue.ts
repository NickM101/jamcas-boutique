import type { AppRouter } from "@jamcas-boutique/api/routers/index";
import type { inferRouterOutputs } from "@trpc/server";

/**
 * API response types for the storefront. Components display only what the
 * catalogue API returns; prices and availability are never recomputed on the
 * client.
 */
export type RouterOutputs = inferRouterOutputs<AppRouter>;
export type ProductListItem =
	RouterOutputs["catalogue"]["listProducts"][number];
export type ProductDetailData = RouterOutputs["catalogue"]["getProduct"];
export type BranchOption = RouterOutputs["catalogue"]["listBranches"][number];
export type CategoryOption =
	RouterOutputs["catalogue"]["listCategories"][number];
export type OccasionOption =
	RouterOutputs["catalogue"]["listOccasions"][number];

export type CatalogueFiltersValue = {
	search: string;
	occasion: string;
	category: string;
};

/** The primary image, falling back to the first image in sort order. */
export function primaryImage<T extends { isPrimary: boolean }>(
	images: T[],
): T | undefined {
	return images.find((image) => image.isPrimary) ?? images[0];
}

/** Variant price override when set, otherwise the product base price. */
export function variantPriceMinor(
	basePriceMinor: number,
	variant: { priceOverrideMinor: number | null } | null | undefined,
): number {
	return variant?.priceOverrideMinor ?? basePriceMinor;
}

export function uniqueSizes(
	variants: { size: string | null; active: boolean }[],
): string[] {
	return [
		...new Set(
			variants.flatMap((variant) =>
				variant.active && variant.size ? [variant.size] : [],
			),
		),
	];
}

export function uniqueColours(
	variants: { colour: string | null; active: boolean }[],
): string[] {
	return [
		...new Set(
			variants.flatMap((variant) =>
				variant.active && variant.colour ? [variant.colour] : [],
			),
		),
	];
}

/** Build a storefront URL, dropping empty filters. */
export function catalogueHref(
	pathname: string,
	filters: Partial<CatalogueFiltersValue>,
): string {
	const params = new URLSearchParams();
	for (const key of ["search", "occasion", "category"] as const) {
		const value = filters[key]?.trim();
		if (value) {
			params.set(key, value);
		}
	}
	const query = params.toString();
	return query ? `${pathname}?${query}` : pathname;
}
