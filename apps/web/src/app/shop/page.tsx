import type { Metadata } from "next";

import { CatalogueBrowser } from "@/features/catalogue/catalogue-browser";
import { STORE_INFO } from "@/lib/store-info";

export const metadata: Metadata = {
	title: "Shop the boutique · Jamcas Boutique",
	description: `Browse ready-made outfits by occasion, category or price at our shop in ${STORE_INFO.shortAddress}, Kenya.`,
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function first(value: string | string[] | undefined): string {
	if (Array.isArray(value)) {
		return value[0] ?? "";
	}
	return value ?? "";
}

export default async function ShopPage({
	searchParams,
}: {
	searchParams: SearchParams;
}) {
	const params = await searchParams;

	return (
		<main className="mx-auto w-full max-w-[1600px] px-4 py-8 sm:py-10">
			<header className="mb-6 space-y-2">
				<p className="text-muted-foreground text-xs font-semibold tracking-[0.2em] uppercase">
					The boutique
				</p>
				<h1 className="font-serif text-3xl font-semibold tracking-tight sm:text-4xl">
					Shop every piece
				</h1>
				<p className="text-muted-foreground max-w-2xl text-sm leading-relaxed">
					Browse by occasion or category, then reserve a free fitting at our
					Chuka Town shop.
				</p>
			</header>

			<CatalogueBrowser
				initialFilters={{
					search: first(params.search),
					occasion: first(params.occasion),
					category: first(params.category),
					sort: first(params.sort),
				}}
			/>
		</main>
	);
}
