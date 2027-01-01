"use client";

import { Button } from "@jamcas-boutique/ui/components/button";
import {
	Empty,
	EmptyContent,
	EmptyDescription,
	EmptyHeader,
	EmptyTitle,
} from "@jamcas-boutique/ui/components/empty";
import { Skeleton } from "@jamcas-boutique/ui/components/skeleton";
import { useQuery } from "@tanstack/react-query";

import { ProductCard } from "@/features/catalogue/product-card";
import {
	type CatalogueFiltersValue,
	parseCatalogueSort,
} from "@/lib/catalogue";
import { useTRPC } from "@/utils/trpc";

type CatalogueListingProps = {
	filters: CatalogueFiltersValue;
	/** Fixed occasion for /occasions/[slug]; overrides the URL occasion filter. */
	occasionSlug?: string;
	onClear?: () => void;
};

function CardSkeletons() {
	return (
		<div
			aria-hidden="true"
			className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4"
		>
			{Array.from({ length: 6 }, (_, index) => (
				<div key={index} className="space-y-2">
					<Skeleton className="aspect-3/4 w-full" />
					<Skeleton className="h-4 w-3/4" />
					<Skeleton className="h-3 w-1/2" />
					<Skeleton className="h-4 w-1/3" />
				</div>
			))}
		</div>
	);
}

export function CatalogueListing({
	filters,
	occasionSlug,
	onClear,
}: CatalogueListingProps) {
	const trpc = useTRPC();
	const products = useQuery(
		trpc.catalogue.listProducts.queryOptions({
			search: filters.search || undefined,
			categorySlug: filters.category || undefined,
			occasionSlug: occasionSlug || filters.occasion || undefined,
			sort: parseCatalogueSort(filters.sort),
		}),
	);

	if (products.isPending) {
		return (
			<div role="status" aria-busy="true">
				<span className="sr-only">Loading pieces</span>
				<CardSkeletons />
			</div>
		);
	}

	if (products.isError) {
		return (
			<div
				role="alert"
				className="border-destructive/40 bg-destructive/5 flex flex-col items-start gap-3 border p-4"
			>
				<p className="text-sm font-medium">We couldn’t load the catalogue.</p>
				<p className="text-muted-foreground text-sm">
					{products.error.message}
				</p>
				<Button
					type="button"
					variant="outline"
					onClick={() => products.refetch()}
				>
					Try again
				</Button>
			</div>
		);
	}

	if (products.data.length === 0) {
		return (
			<Empty className="border">
				<EmptyHeader>
					<EmptyTitle>No pieces found</EmptyTitle>
					<EmptyDescription>
						Try another occasion, category, or search term.
					</EmptyDescription>
				</EmptyHeader>
				{onClear && (
					<EmptyContent>
						<Button type="button" variant="outline" onClick={onClear}>
							Clear filters
						</Button>
					</EmptyContent>
				)}
			</Empty>
		);
	}

	return (
		<div className="space-y-3">
			<p className="text-muted-foreground text-sm" aria-live="polite">
				{products.data.length} {products.data.length === 1 ? "piece" : "pieces"}
			</p>
			<div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
				{products.data.map((product) => (
					<ProductCard key={product.id} product={product} />
				))}
			</div>
		</div>
	);
}
