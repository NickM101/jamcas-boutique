import type { Route } from "next";

/** Canonical storefront URL for a product slug. */
export function productPath(slug: string): Route {
	return `/products/${slug}` as Route;
}

/**
 * Where a product request should permanently redirect, or null when the URL is
 * already canonical. Legacy style-number URLs resolve to the same product and
 * are redirected to its slug.
 */
export function canonicalProductPath(
	requested: string,
	slug: string,
): Route | null {
	return requested === slug ? null : productPath(slug);
}
