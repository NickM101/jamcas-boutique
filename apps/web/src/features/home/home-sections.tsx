"use client";

import { useQuery } from "@tanstack/react-query";

import { ProductRow } from "@/features/home/product-row";
import { ShopByOccasion } from "@/features/home/shop-by-occasion";
import { SocialSection } from "@/features/home/social-section";
import { VisitSection } from "@/features/home/visit-section";
import { useTRPC } from "@/utils/trpc";

/**
 * Curated storefront below the hero. Every row is backed by the public
 * catalogue query: newest pieces, occasion groups, the cheapest pieces and
 * the best sellers ranked from settled sales.
 */
export function HomeSections() {
	const trpc = useTRPC();

	const december = useQuery(
		trpc.catalogue.listProducts.queryOptions({ sort: "newest", limit: 4 }),
	);
	const budget = useQuery(
		trpc.catalogue.listProducts.queryOptions({ sort: "price-asc", limit: 4 }),
	);
	const topSellers = useQuery(
		trpc.catalogue.listProducts.queryOptions({ sort: "popular", limit: 4 }),
	);
	const allProducts = useQuery(
		trpc.catalogue.listProducts.queryOptions({ limit: 48 }),
	);
	const occasions = useQuery(trpc.catalogue.listOccasions.queryOptions());

	return (
		<>
			<ProductRow
				id="dressed-for-december"
				title="Dressed for December"
				description="Festive pieces for celebrations, church and long evenings out."
				href="/shop?sort=newest"
				hrefLabel="View all December looks"
				products={december.data}
				isPending={december.isPending}
				isError={december.isError}
				retry={() => december.refetch()}
			/>

			<ShopByOccasion
				occasions={occasions.data}
				products={allProducts.data}
				isPending={occasions.isPending || allProducts.isPending}
				isError={occasions.isError || allProducts.isError}
				retry={() => {
					occasions.refetch();
					allProducts.refetch();
				}}
			/>

			<ProductRow
				id="budget-friendly"
				title="Budget friendly looks"
				description="Good style without stretching the budget, from accessories to full outfits."
				href="/shop?sort=price-asc"
				hrefLabel="View all budget looks"
				products={budget.data}
				isPending={budget.isPending}
				isError={budget.isError}
				retry={() => budget.refetch()}
			/>

			<ProductRow
				id="top-sellers"
				title="Top sellers"
				description="The pieces customers keep coming back for, ranked by what has actually sold."
				href="/shop?sort=popular"
				hrefLabel="View all top sellers"
				products={topSellers.data}
				isPending={topSellers.isPending}
				isError={topSellers.isError}
				retry={() => topSellers.refetch()}
			/>

			<SocialSection />
			<VisitSection />
		</>
	);
}
