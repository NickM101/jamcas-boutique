"use client";

import { Button } from "@jamcas-boutique/ui/components/button";
import {
	Empty,
	EmptyContent,
	EmptyDescription,
	EmptyHeader,
	EmptyTitle,
} from "@jamcas-boutique/ui/components/empty";
import { useQuery } from "@tanstack/react-query";
import type { Route } from "next";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { CatalogueFilters } from "@/features/catalogue/catalogue-filters";
import { CatalogueListing } from "@/features/catalogue/catalogue-listing";
import { useTrackEngagementEvent } from "@/features/engagement/use-engagement";
import { type CatalogueFiltersValue, catalogueHref } from "@/lib/catalogue";
import { useTRPC } from "@/utils/trpc";

type OccasionBrowserProps = {
	occasionSlug: string;
	initialFilters: CatalogueFiltersValue;
};

function titleFromSlug(slug: string): string {
	return slug
		.split("-")
		.map((part) => part.charAt(0).toUpperCase() + part.slice(1))
		.join(" ");
}

export function OccasionBrowser({
	occasionSlug,
	initialFilters,
}: OccasionBrowserProps) {
	const router = useRouter();
	const trpc = useTRPC();
	const occasions = useQuery(trpc.catalogue.listOccasions.queryOptions());
	const categories = useQuery(trpc.catalogue.listCategories.queryOptions());

	const occasion = occasions.data?.find((item) => item.slug === occasionSlug);
	const categoryId = categories.data?.find(
		(category) => category.slug === initialFilters.category,
	)?.id;
	const pathname = `/occasions/${occasionSlug}`;

	// Browsing events for signed-in customers; guests are ignored by the hook.
	useTrackEngagementEvent(
		occasion ? { eventType: "OCCASION_VIEW", occasionId: occasion.id } : null,
	);
	useTrackEngagementEvent(
		categoryId ? { eventType: "CATEGORY_VIEW", categoryId } : null,
	);
	useTrackEngagementEvent(
		initialFilters.search
			? { eventType: "PRODUCT_SEARCH", searchTerm: initialFilters.search }
			: null,
	);

	const updateFilters = (next: CatalogueFiltersValue) => {
		router.push(catalogueHref(pathname, next) as Route);
	};

	const hasExtraFilters = Boolean(
		initialFilters.search || initialFilters.category,
	);
	const clearFilters = hasExtraFilters
		? () => router.push(pathname as Route)
		: undefined;

	if (occasions.isSuccess && !occasion) {
		return (
			<Empty className="border">
				<EmptyHeader>
					<EmptyTitle>Occasion not found</EmptyTitle>
					<EmptyDescription>
						That occasion may have been renamed. Browse the occasions we
						currently style for.
					</EmptyDescription>
				</EmptyHeader>
				<EmptyContent>
					<Link href="/occasions">
						<Button type="button" variant="outline">
							Browse occasions
						</Button>
					</Link>
				</EmptyContent>
			</Empty>
		);
	}

	return (
		<div className="space-y-6">
			<header className="space-y-1">
				<p className="text-muted-foreground text-xs tracking-wide uppercase">
					Occasion
				</p>
				<h1 className="text-2xl font-semibold sm:text-3xl">
					{occasion?.name ?? titleFromSlug(occasionSlug)}
				</h1>
				{occasion?.description && (
					<p className="text-muted-foreground text-sm">
						{occasion.description}
					</p>
				)}
			</header>
			<CatalogueFilters
				value={initialFilters}
				categories={categories.data}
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
