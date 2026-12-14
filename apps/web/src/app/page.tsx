import { CatalogueBrowser } from "@/features/catalogue/catalogue-browser";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function first(value: string | string[] | undefined): string {
	if (Array.isArray(value)) {
		return value[0] ?? "";
	}
	return value ?? "";
}

export default async function Home({
	searchParams,
}: {
	searchParams: SearchParams;
}) {
	const params = await searchParams;

	return (
		<main className="mx-auto w-full max-w-6xl px-4 py-6">
			<section className="mb-6 space-y-2">
				<p className="text-muted-foreground text-xs tracking-widest uppercase">
					Chuka, Kenya · Two branches
				</p>
				<h1 className="text-2xl font-semibold sm:text-3xl">
					Find your next occasion piece
				</h1>
				<p className="text-muted-foreground max-w-2xl text-sm">
					Ready-made outfits for weddings, church, office and everyday wear.
					Browse the catalogue, then reserve a free fitting at either branch.
				</p>
			</section>

			<CatalogueBrowser
				initialFilters={{
					search: first(params.search),
					occasion: first(params.occasion),
					category: first(params.category),
				}}
			/>
		</main>
	);
}
