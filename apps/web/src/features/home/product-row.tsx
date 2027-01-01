import { Skeleton } from "@jamcas-boutique/ui/components/skeleton";
import { ArrowRight } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";

import { ProductCard } from "@/features/catalogue/product-card";
import type { ProductListItem } from "@/lib/catalogue";

type ProductRowProps = {
	id: string;
	title: string;
	description?: string;
	href: string;
	hrefLabel?: string;
	products: ProductListItem[] | undefined;
	isPending: boolean;
	isError: boolean;
	retry?: () => void;
};

function RowSkeleton() {
	return (
		<div
			aria-hidden="true"
			className="grid grid-cols-2 gap-3 sm:gap-5 md:grid-cols-4"
		>
			{Array.from({ length: 4 }, (_, index) => (
				<div key={index} className="space-y-2">
					<Skeleton className="aspect-3/4 w-full rounded-2xl" />
					<Skeleton className="h-4 w-3/4" />
					<Skeleton className="h-4 w-1/3" />
				</div>
			))}
		</div>
	);
}

/** Editorial product row: four pieces, then a single View all action. */
export function ProductRow({
	id,
	title,
	description,
	href,
	hrefLabel = "View all",
	products,
	isPending,
	isError,
	retry,
}: ProductRowProps) {
	return (
		<section
			id={id}
			aria-labelledby={`${id}-heading`}
			className="mx-auto w-full max-w-[1600px] scroll-mt-28 px-4 py-8 sm:py-10"
		>
			<div className="mb-5 space-y-1.5 sm:mb-6">
				<h2
					id={`${id}-heading`}
					className="font-serif text-2xl font-semibold tracking-tight sm:text-3xl"
				>
					{title}
				</h2>
				{description && (
					<p className="text-muted-foreground max-w-xl text-sm leading-relaxed">
						{description}
					</p>
				)}
			</div>

			{isPending ? (
				<RowSkeleton />
			) : isError ? (
				<div className="border-border flex flex-col items-start gap-2 border border-dashed p-5">
					<p className="text-sm font-medium">We couldn’t load these pieces.</p>
					{retry && (
						<button
							type="button"
							onClick={retry}
							className="text-primary text-sm font-semibold underline-offset-4 hover:underline"
						>
							Try again
						</button>
					)}
				</div>
			) : products && products.length > 0 ? (
				<div className="grid grid-cols-2 gap-3 sm:gap-5 md:grid-cols-4">
					{products.map((product) => (
						<ProductCard key={product.id} product={product} />
					))}
				</div>
			) : (
				<p className="text-muted-foreground border-border border border-dashed p-5 text-sm">
					New pieces are on their way to the boutique.
				</p>
			)}

			<div className="mt-6 flex justify-center">
				<Link
					href={href as Route}
					className="border-foreground/20 hover:bg-foreground hover:text-background inline-flex min-h-11 items-center gap-2 rounded-full border px-6 text-sm font-semibold transition-colors"
				>
					{hrefLabel}
					<ArrowRight aria-hidden="true" className="size-4" />
				</Link>
			</div>
		</section>
	);
}
