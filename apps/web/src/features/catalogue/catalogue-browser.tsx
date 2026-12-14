"use client";

import { useQuery } from "@tanstack/react-query";
import type { Route } from "next";
import { useRouter } from "next/navigation";

import { CatalogueFilters } from "@/features/catalogue/catalogue-filters";
import { CatalogueListing } from "@/features/catalogue/catalogue-listing";
import { type CatalogueFiltersValue, catalogueHref } from "@/lib/catalogue";
import { useTRPC } from "@/utils/trpc";

type CatalogueBrowserProps = {
	initialFilters: CatalogueFiltersValue;
};

/** Storefront home: filters live in the URL so results are shareable. */
export function CatalogueBrowser({ initialFilters }: CatalogueBrowserProps) {
	const router = useRouter();
	const trpc = useTRPC();
	const categories = useQuery(trpc.catalogue.listCategories.queryOptions());
	const occasions = useQuery(trpc.catalogue.listOccasions.queryOptions());

	const updateFilters = (next: CatalogueFiltersValue) => {
		router.push(catalogueHref("/", next) as Route);
	};

	const clearFilters = () => {
		router.push("/");
	};

	return (
		<div className="space-y-6">
			<CatalogueFilters
				value={initialFilters}
				categories={categories.data}
				occasions={occasions.data}
				onChange={updateFilters}
				onClear={clearFilters}
			/>
			<CatalogueListing filters={initialFilters} onClear={clearFilters} />
		</div>
	);
}
