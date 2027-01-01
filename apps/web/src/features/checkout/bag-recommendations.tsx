"use client";

import { Button } from "@jamcas-boutique/ui/components/button";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { useRef } from "react";

import { ProductCard } from "@/features/catalogue/product-card";
import { useTRPC } from "@/utils/trpc";

import { useCart } from "./cart-context";

/**
 * "May interest you" rail under the bag: catalogue pieces excluding anything
 * already in the bag, in a horizontally scrolling row with arrow controls.
 * The section is optional — it renders nothing while the catalogue loads,
 * fails, or has nothing new to show, so the bag never depends on it.
 */
export function BagRecommendations() {
	const cart = useCart();
	const trpc = useTRPC();
	const scrollRef = useRef<HTMLDivElement>(null);

	const bagSlugs = new Set(
		cart.items.flatMap((item) => (item.slug ? [item.slug] : [])),
	);

	const productsQuery = useQuery({
		...trpc.catalogue.listProducts.queryOptions({ limit: 12 }),
		enabled: cart.hydrated && cart.items.length > 0,
	});

	if (!cart.hydrated || cart.items.length === 0) {
		return null;
	}

	const products = (productsQuery.data ?? []).filter(
		(product) => !bagSlugs.has(product.slug),
	);

	if (
		productsQuery.isPending ||
		productsQuery.isError ||
		products.length === 0
	) {
		return null;
	}

	function scrollBy(direction: 1 | -1) {
		const scroller = scrollRef.current;
		if (!scroller) {
			return;
		}
		scroller.scrollBy?.({
			left: direction * scroller.clientWidth * 0.8,
			behavior: "smooth",
		});
	}

	return (
		<section aria-labelledby="bag-recommendations-heading" className="mt-14">
			<div className="flex items-center justify-between gap-4">
				<h2
					id="bag-recommendations-heading"
					className="text-sm font-bold tracking-wide uppercase"
				>
					May interest you
				</h2>
				<div className="flex items-center">
					<Button
						type="button"
						variant="ghost"
						size="icon"
						className="size-11 rounded-full"
						aria-label="Show previous recommended pieces"
						onClick={() => scrollBy(-1)}
					>
						<ArrowLeft aria-hidden="true" className="size-4" />
					</Button>
					<Button
						type="button"
						variant="ghost"
						size="icon"
						className="size-11 rounded-full"
						aria-label="Show next recommended pieces"
						onClick={() => scrollBy(1)}
					>
						<ArrowRight aria-hidden="true" className="size-4" />
					</Button>
				</div>
			</div>
			<div
				ref={scrollRef}
				className="mt-4 flex snap-x snap-mandatory scrollbar-thin gap-3 overflow-x-auto pb-2 sm:gap-4"
			>
				{products.map((product) => (
					<div key={product.id} className="w-40 shrink-0 snap-start sm:w-56">
						<ProductCard product={product} />
					</div>
				))}
			</div>
		</section>
	);
}
