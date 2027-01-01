import { OccasionBrowser } from "@/features/catalogue/occasion-browser";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function first(value: string | string[] | undefined): string {
	if (Array.isArray(value)) {
		return value[0] ?? "";
	}
	return value ?? "";
}

export default async function OccasionPage({
	params,
	searchParams,
}: {
	params: Promise<{ slug: string }>;
	searchParams: SearchParams;
}) {
	const [{ slug }, query] = await Promise.all([params, searchParams]);

	return (
		<main className="mx-auto w-full max-w-[1600px] px-4 py-6">
			<OccasionBrowser
				occasionSlug={slug}
				initialFilters={{
					search: first(query.search),
					occasion: "",
					category: first(query.category),
				}}
			/>
		</main>
	);
}
