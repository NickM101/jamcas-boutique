"use client";

import { Skeleton } from "@jamcas-boutique/ui/components/skeleton";
import { ArrowRight } from "lucide-react";
import type { Route } from "next";
import Image from "next/image";
import Link from "next/link";
import { useMemo } from "react";

import type { OccasionOption, ProductListItem } from "@/lib/catalogue";

type ShopByOccasionProps = {
	occasions: OccasionOption[] | undefined;
	products: ProductListItem[] | undefined;
	isPending: boolean;
	isError: boolean;
	retry?: () => void;
};

/** Local boutique shots used when an occasion has no product photo yet. */
const FALLBACK_IMAGES = [
	"/hero/boutique-1.jpg",
	"/hero/boutique-2.jpg",
	"/hero/boutique-3.jpg",
	"/hero/boutique-4.jpg",
] as const;

/**
 * Occasion tiles: a tall photo per occasion with the occasion name over the
 * bottom edge. Product photos are preferred; the boutique hero shots stand in
 * until the occasion has photographed stock.
 */
export function ShopByOccasion({
	occasions,
	products,
	isPending,
	isError,
	retry,
}: ShopByOccasionProps) {
	const imageByOccasion = useMemo(() => {
		const grouped = new Map<string, { src: string; alt: string }>();
		for (const product of products ?? []) {
			const image =
				product.images.find((item) => item.isPrimary) ?? product.images[0];
			if (!image) continue;
			for (const occasion of product.occasions) {
				if (!grouped.has(occasion.slug)) {
					grouped.set(occasion.slug, {
						src: image.secureUrl,
						alt: image.altText ?? product.name,
					});
				}
			}
		}
		return grouped;
	}, [products]);

	return (
		<section
			id="shop-by-occasion"
			aria-labelledby="shop-by-occasion-heading"
			className="mx-auto w-full max-w-[1600px] scroll-mt-28 px-4 py-8 sm:py-10"
		>
			<div className="mb-5 space-y-1.5 sm:mb-6">
				<h2
					id="shop-by-occasion-heading"
					className="font-serif text-2xl font-semibold tracking-tight sm:text-3xl"
				>
					Shop by occasion
				</h2>
				<p className="text-muted-foreground max-w-xl text-sm leading-relaxed">
					Weddings, church, office days and date nights. Pick the moment and
					we’ll show the outfits styled for it.
				</p>
			</div>

			{isPending ? (
				<div
					aria-hidden="true"
					className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5 lg:grid-cols-5"
				>
					{Array.from({ length: 4 }, (_, index) => (
						<Skeleton key={index} className="aspect-3/4 w-full" />
					))}
				</div>
			) : isError ? (
				<div className="border-border flex flex-col items-start gap-2 border border-dashed p-5">
					<p className="text-sm font-medium">We couldn’t load occasions.</p>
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
			) : occasions && occasions.length > 0 ? (
				<>
					<div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5 lg:grid-cols-5">
						{occasions.map((occasion, index) => {
							const image = imageByOccasion.get(occasion.slug);
							const fallback =
								FALLBACK_IMAGES[index % FALLBACK_IMAGES.length] ??
								FALLBACK_IMAGES[0];
							return (
								<Link
									key={occasion.id}
									href={`/occasions/${occasion.slug}` as Route}
									className="group bg-muted focus-visible:ring-ring relative aspect-3/4 overflow-hidden focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
								>
									{image ? (
										// biome-ignore lint/performance/noImgElement: catalogue images are served from the API/CDN, not the Next image pipeline.
										<img
											src={image.src}
											alt={image.alt}
											loading="lazy"
											className="size-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]"
										/>
									) : (
										<Image
											src={fallback}
											alt=""
											fill
											sizes="(min-width: 768px) 25vw, 50vw"
											className="object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]"
										/>
									)}
									<span
										aria-hidden="true"
										className="absolute inset-0 bg-gradient-to-t from-black/65 via-black/10 to-transparent"
									/>
									<span className="absolute inset-x-0 bottom-4 px-3 text-center text-sm font-medium tracking-[0.16em] text-white uppercase drop-shadow">
										{occasion.name}
									</span>
								</Link>
							);
						})}
					</div>

					<div className="mt-6 flex justify-center">
						<Link
							href="/occasions"
							className="border-foreground/20 hover:bg-foreground hover:text-background inline-flex min-h-11 items-center gap-2 rounded-full border px-6 text-sm font-semibold transition-colors"
						>
							View all occasions
							<ArrowRight aria-hidden="true" className="size-4" />
						</Link>
					</div>
				</>
			) : (
				<p className="text-muted-foreground text-sm">No occasions yet.</p>
			)}
		</section>
	);
}
