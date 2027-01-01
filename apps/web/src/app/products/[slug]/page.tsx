import { ProductDetail } from "@/features/catalogue/product-detail";

export default async function ProductPage({
	params,
}: {
	params: Promise<{ slug: string }>;
}) {
	const { slug } = await params;

	return (
		<main className="mx-auto w-full max-w-[1600px] px-3 py-6 sm:px-6">
			<ProductDetail slug={slug} />
		</main>
	);
}
