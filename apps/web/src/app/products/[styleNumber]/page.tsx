import { ProductDetail } from "@/features/catalogue/product-detail";

export default async function ProductPage({
	params,
}: {
	params: Promise<{ styleNumber: string }>;
}) {
	const { styleNumber } = await params;

	return (
		<main className="mx-auto w-full max-w-6xl px-4 py-6">
			<ProductDetail styleNumber={styleNumber} />
		</main>
	);
}
