"use client";

import { useQuery } from "@tanstack/react-query";
import type { Route } from "next";
import { useRouter } from "next/navigation";

import { CatalogueListing } from "@/features/catalogue/catalogue-listing";
import { CatalogueToolbar } from "@/features/catalogue/catalogue-toolbar";
import { useTrackEngagementEvent } from "@/features/engagement/use-engagement";
import { type CatalogueFiltersValue, catalogueHref } from "@/lib/catalogue";
import { useTRPC } from "@/utils/trpc";

type CatalogueBrowserProps = {
	initialFilters: CatalogueFiltersValue;
	/** Fixed occasion for /occasions/[slug]; overrides the URL occasion filter. */
	occasionSlug?: string;
};

/** Shop page: filters live in the URL so results are shareable. */
export function CatalogueBrowser({
	initialFilters,
	occasionSlug,
}: CatalogueBrowserProps) {
	const router = useRouter();
	const trpc = useTRPC();
	const categories = useQuery(trpc.catalogue.listCategories.queryOptions());
	const occasions = useQuery(trpc.catalogue.listOccasions.queryOptions());

	const categoryId = categories.data?.find(
		(category) => category.slug === initialFilters.category,
	)?.id;

	// Browsing events for signed-in customers; guests are ignored by the hook.
	useTrackEngagementEvent(
		categoryId ? { eventType: "CATEGORY_VIEW", categoryId } : null,
	);
	useTrackEngagementEvent(
		initialFilters.search
			? { eventType: "PRODUCT_SEARCH", searchTerm: initialFilters.search }
			: null,
	);

	const pathname = occasionSlug ? `/occasions/${occasionSlug}` : "/shop";
	const updateFilters = (next: CatalogueFiltersValue) => {
		router.push(catalogueHref(pathname, next) as Route);
	};

	const clearFilters = () => {
		router.push(pathname as Route);
	};

	return (
		<div className="space-y-6">
			<CatalogueToolbar
				value={initialFilters}
				categories={categories.data}
				occasions={occasions.data}
				onChange={updateFilters}
				onClear={clearFilters}
			/>
			<CatalogueListing
				filters={initialFilters}
				occasionSlug={occasionSlug}
				onClear={clearFilters}
			/>
		</div>
	);
}
