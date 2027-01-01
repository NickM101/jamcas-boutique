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
	/** Catalogue ordering; empty means the API's default name order. */
	sort?: string;
};

export const CATALOGUE_SORTS = [
	"name",
	"newest",
	"price-asc",
	"price-desc",
	"popular",
] as const;
export type CatalogueSort = (typeof CATALOGUE_SORTS)[number];

export const SORT_LABELS: Record<CatalogueSort, string> = {
	name: "Featured",
	newest: "New arrivals",
	"price-asc": "Price: low to high",
	"price-desc": "Price: high to low",
	popular: "Top sellers",
};

/** Narrow a URL sort value to one the API accepts. */
export function parseCatalogueSort(value: string | undefined): CatalogueSort {
	return CATALOGUE_SORTS.find((sort) => sort === value) ?? "name";
}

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

type SelectableVariant = {
	size: string | null;
	colour: string | null;
};

/**
 * Resolve a size or colour change to an existing variant.
 *
 * Keeps the other attribute when the combination exists; otherwise falls back
 * to the first variant with the requested attribute. Without this, choosing a
 * size that does not exist in the selected colour leaves no valid variant and
 * the UI silently shows the base price.
 */
export function pickVariantForSelection<T extends SelectableVariant>(
	variants: T[],
	current: T | undefined,
	change: { type: "size" | "colour"; value: string },
): T | undefined {
	const other = change.type === "size" ? current?.colour : current?.size;
	const exact = variants.find(
		(variant) =>
			variant[change.type] === change.value &&
			(other === undefined ||
				variant[change.type === "size" ? "colour" : "size"] === other),
	);

	return (
		exact ??
		variants.find((variant) => variant[change.type] === change.value) ??
		current
	);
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
	for (const key of ["search", "occasion", "category", "sort"] as const) {
		const value = filters[key]?.trim();
		if (value) {
			params.set(key, value);
		}
	}
	const query = params.toString();
	return query ? `${pathname}?${query}` : pathname;
}
