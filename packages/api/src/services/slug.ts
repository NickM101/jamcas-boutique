/**
 * Product slugs are the canonical public URL identifier.
 *
 * The same format is enforced by the `products_slug_format_check` database
 * constraint, so invalid values can never be persisted even if a caller skips
 * validation.
 */
export const PRODUCT_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const PRODUCT_SLUG_MAX_LENGTH = 120;

/** Turn free text into a slug: lowercase letters, digits and single hyphens. */
export function slugify(value: string): string {
	return value
		.normalize("NFKD")
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "")
		.slice(0, PRODUCT_SLUG_MAX_LENGTH)
		.replace(/-+$/g, "");
}

export function isValidProductSlug(value: string): boolean {
	return (
		value.length <= PRODUCT_SLUG_MAX_LENGTH && PRODUCT_SLUG_PATTERN.test(value)
	);
}
