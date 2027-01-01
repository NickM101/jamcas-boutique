"use client";

import { Button, buttonVariants } from "@jamcas-boutique/ui/components/button";
import { Skeleton } from "@jamcas-boutique/ui/components/skeleton";
import { useQuery } from "@tanstack/react-query";
import { CalendarCheck, Check, Plus } from "lucide-react";
import Link from "next/link";
import { permanentRedirect } from "next/navigation";
import { useEffect, useState } from "react";

import { Drawer } from "@/components/store/drawer";
import { ProductImage } from "@/components/store/product-image";
import { DetailsDrawer } from "@/features/catalogue/details-drawer";
import { MeasurementsDrawer } from "@/features/catalogue/measurements-drawer";
import { NotifySizeDrawer } from "@/features/catalogue/notify-size-drawer";
import { ProductCard } from "@/features/catalogue/product-card";
import { ProductStickyBar } from "@/features/catalogue/product-sticky-bar";
import { VariantSelector } from "@/features/catalogue/variant-selector";
import { AddToBag } from "@/features/checkout/add-to-bag";
import { useTrackEngagementEvent } from "@/features/engagement/use-engagement";
import { formatAppointmentDateTime } from "@/features/reservations/format";
import { ReserveSection } from "@/features/reservations/reserve-section";
import { findActiveReservationForVariant } from "@/features/reservations/status";
import { useMyReservations } from "@/features/reservations/use-reservations";
import { WishlistButton } from "@/features/wishlist/wishlist-button";
import { authClient } from "@/lib/auth-client";
import {
	type ProductListItem,
	pickVariantForSelection,
	primaryImage,
	variantPriceMinor,
} from "@/lib/catalogue";
import { formatKes } from "@/lib/money";
import { canonicalProductPath } from "@/lib/product-url";
import { useTRPC } from "@/utils/trpc";

/**
 * Affinity for "You may also like": same category first, then shared
 * occasions. Products with neither still fill the row, so the section never
 * looks broken on a thin catalogue.
 */
function relatedScore(
	item: ProductListItem,
	product: {
		category: { id: string };
		occasions: { id: string }[];
	},
): number {
	const sameCategory = item.category.id === product.category.id ? 2 : 0;
	const sharedOccasion = item.occasions.some((occasion) =>
		product.occasions.some((own) => own.id === occasion.id),
	)
		? 1
		: 0;
	return sameCategory + sharedOccasion;
}

function DetailSkeleton() {
	return (
		<div role="status" aria-busy="true">
			<span className="sr-only">Loading piece</span>
			<div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:gap-10">
				<div className="grid grid-cols-2 gap-3">
					<Skeleton className="aspect-3/4 w-full" />
					<Skeleton className="aspect-3/4 w-full" />
					<Skeleton className="aspect-3/4 w-full" />
					<Skeleton className="aspect-3/4 w-full" />
				</div>
				<div className="space-y-3">
					<Skeleton className="h-4 w-1/3" />
					<Skeleton className="h-8 w-3/4" />
					<Skeleton className="h-5 w-1/4" />
					<Skeleton className="h-24 w-full" />
					<Skeleton className="h-11 w-full" />
				</div>
			</div>
		</div>
	);
}

export function ProductDetail({ slug }: { slug: string }) {
	const trpc = useTRPC();

	const productQuery = useQuery(
		trpc.catalogue.getProduct.queryOptions({ slug }),
	);

	const relatedQuery = useQuery(
		trpc.catalogue.listProducts.queryOptions({ limit: 24 }),
	);

	const { data: session } = authClient.useSession();
	const myReservations = useMyReservations(Boolean(session));

	// One PRODUCT_VIEW per product opened; the hook dedupes re-renders.
	useTrackEngagementEvent(
		productQuery.data
			? { eventType: "PRODUCT_VIEW", productId: productQuery.data.id }
			: null,
	);

	const [selectedVariantId, setSelectedVariantId] = useState<string>();
	const [measurementsOpen, setMeasurementsOpen] = useState(false);
	const [reserveOpen, setReserveOpen] = useState(false);
	const [detailsOpen, setDetailsOpen] = useState(false);
	const [notifySize, setNotifySize] = useState<string | null>(null);
	const [showQuickAdd, setShowQuickAdd] = useState(false);
	const [purchaseNode, setPurchaseNode] = useState<HTMLDivElement | null>(null);

	// The quick-add bar appears once the main buy controls scroll above the
	// viewport, and hides again as soon as they come back.
	useEffect(() => {
		if (!purchaseNode || typeof IntersectionObserver === "undefined") {
			return;
		}
		const observer = new IntersectionObserver(
			([entry]) => {
				if (!entry) {
					return;
				}
				setShowQuickAdd(
					!entry.isIntersecting && entry.boundingClientRect.top < 0,
				);
			},
			{ threshold: 0 },
		);
		observer.observe(purchaseNode);
		return () => observer.disconnect();
	}, [purchaseNode]);

	if (productQuery.isPending) {
		return <DetailSkeleton />;
	}

	if (productQuery.isError) {
		const notFound = productQuery.error.data?.code === "NOT_FOUND";

		return (
			<div
				role="alert"
				className="border-destructive/40 bg-destructive/5 space-y-3 border p-4"
			>
				<h1 className="text-lg font-semibold">
					{notFound
						? "We couldn’t find that piece"
						: "We couldn’t load this piece"}
				</h1>
				<p className="text-muted-foreground text-sm">
					{productQuery.error.message}
				</p>
				<div className="flex flex-wrap gap-2">
					<button
						type="button"
						className={buttonVariants({ variant: "outline" })}
						onClick={() => productQuery.refetch()}
					>
						Try again
					</button>
					<Link href="/" className={buttonVariants({ variant: "ghost" })}>
						Back to shop
					</Link>
				</div>
			</div>
		);
	}

	const product = productQuery.data;
	// Legacy style-number URLs still resolve; send them to the canonical slug.
	const canonicalPath = canonicalProductPath(slug, product.slug);
	if (canonicalPath) {
		permanentRedirect(canonicalPath);
	}

	const activeVariants = product.variants.filter((variant) => variant.active);
	const selectedVariant =
		activeVariants.find((variant) => variant.id === selectedVariantId) ??
		activeVariants[0];
	const selectedSize = selectedVariant?.size ?? undefined;
	const selectedColour = selectedVariant?.colour ?? undefined;
	const price = variantPriceMinor(product.basePriceMinor, selectedVariant);
	const availability = selectedVariant?.availability;
	const isCheckingAvailability = productQuery.isPlaceholderData;
	const mainImage = primaryImage(product.images) ?? product.images[0] ?? null;

	// One storefront answer for stock, but a fitting still happens at a branch:
	// pick the branch with stock for the selected variant without asking.
	const reserveBranch = availability?.byBranch.find(
		(branch) => branch.available > 0,
	);
	const canReserve =
		!isCheckingAvailability &&
		Boolean(selectedVariant && reserveBranch && availability?.available);

	// Server-backed reserved state: creating or cancelling a fitting
	// invalidates the customer's reservations query, so this stays accurate
	// across drawer closes and page reloads without local state.
	const reservedFitting = selectedVariant
		? findActiveReservationForVariant(myReservations.data, selectedVariant.id)
		: undefined;

	const wishlistItem = {
		slug: product.slug,
		name: product.name,
		imageUrl: mainImage?.secureUrl ?? null,
		imageAlt: mainImage?.altText ?? null,
		priceMinor: price,
	};

	const relatedProducts = (relatedQuery.data ?? [])
		.filter((item) => item.id !== product.id)
		.sort((a, b) => relatedScore(b, product) - relatedScore(a, product))
		.slice(0, 4);

	function selectSize(nextSize: string) {
		const next = pickVariantForSelection(activeVariants, selectedVariant, {
			type: "size",
			value: nextSize,
		});
		if (next) setSelectedVariantId(next.id);
	}

	function selectColour(nextColour: string) {
		const next = pickVariantForSelection(activeVariants, selectedVariant, {
			type: "colour",
			value: nextColour,
		});
		if (next) setSelectedVariantId(next.id);
	}

	return (
		<div className={showQuickAdd ? "pb-28" : undefined}>
			<div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start lg:gap-10">
				<div className="min-w-0" data-testid="product-gallery">
					<div className="grid grid-cols-2 gap-2 sm:gap-3">
						{product.images.length > 0 ? (
							product.images.map((image) => (
								// biome-ignore lint/performance/noImgElement: catalogue images are served from the API/CDN, not the Next image pipeline.
								<img
									key={image.id}
									src={image.secureUrl}
									alt={image.altText ?? product.name}
									className="aspect-3/4 w-full border object-cover"
								/>
							))
						) : (
							<ProductImage
								image={null}
								name={product.name}
								className="border"
							/>
						)}
					</div>
				</div>

				<div
					className="space-y-5 lg:sticky lg:top-52 lg:self-start"
					data-testid="product-details"
				>
					<div className="space-y-1">
						<p className="text-muted-foreground text-xs tracking-wide uppercase">
							{product.category.name} · {product.styleNumber}
						</p>
						<h1 className="text-2xl font-semibold sm:text-3xl">
							{product.name}
						</h1>
						<p data-testid="product-price" className="text-lg font-medium">
							{formatKes(price)}
						</p>
					</div>

					<VariantSelector
						variants={activeVariants}
						size={selectedSize}
						onSizeChange={selectSize}
						colour={selectedColour}
						onColourChange={selectColour}
						isCheckingAvailability={isCheckingAvailability}
						onMeasurements={() => setMeasurementsOpen(true)}
						onNotifySize={setNotifySize}
					/>

					<div ref={setPurchaseNode} className="space-y-2">
						{selectedVariant ? (
							<AddToBag
								key={selectedVariant.id}
								variant={{
									variantId: selectedVariant.id,
									productName: product.name,
									sku: selectedVariant.sku,
									size: selectedVariant.size,
									colour: selectedVariant.colour,
									unitPriceMinor: price,
									slug: product.slug,
									imageUrl: mainImage?.secureUrl ?? null,
									imageAlt: mainImage?.altText ?? null,
								}}
								imageUrl={mainImage?.secureUrl}
								disabled={(availability?.available ?? 0) < 1}
								actions={
									<WishlistButton
										className="size-11 shrink-0 rounded-none border"
										item={wishlistItem}
									/>
								}
							/>
						) : null}

						{reservedFitting ? (
							<Link
								href="/account/reservations"
								className={buttonVariants({
									variant: "secondary",
									size: "lg",
									className: "min-h-11 w-full text-sm font-semibold",
								})}
							>
								<Check aria-hidden="true" />
								Fitting reserved ·{" "}
								{formatAppointmentDateTime(reservedFitting.appointment.startAt)}
							</Link>
						) : (
							<Button
								type="button"
								variant="secondary"
								size="lg"
								disabled={!canReserve}
								onClick={() => setReserveOpen(true)}
								className="border-foreground/30 min-h-11 w-full text-sm font-semibold"
							>
								<CalendarCheck aria-hidden="true" />
								Reserve for fitting
							</Button>
						)}
						<p className="text-muted-foreground text-xs">
							{reservedFitting
								? "Your fitting is reserved. Manage or cancel it in your reservations."
								: "Free fitting. Sign in when you reserve to hold the piece."}
						</p>
					</div>

					<button
						type="button"
						onClick={() => setDetailsOpen(true)}
						className="focus-visible:ring-ring flex w-full items-center justify-between gap-3 border-t pt-4 text-sm font-medium focus-visible:ring-2 focus-visible:outline-none"
					>
						Details
						<Plus aria-hidden="true" className="size-4" />
					</button>
				</div>
			</div>

			{relatedProducts.length > 0 ? (
				<section
					aria-labelledby="related-heading"
					className="mt-12 border-t pt-8"
				>
					<h2
						id="related-heading"
						className="font-serif text-2xl font-semibold tracking-tight sm:text-3xl"
					>
						You may also like
					</h2>
					<div className="mt-5 grid grid-cols-2 gap-3 sm:gap-5 md:grid-cols-4">
						{relatedProducts.map((item) => (
							<ProductCard key={item.id} product={item} />
						))}
					</div>
				</section>
			) : null}

			<MeasurementsDrawer
				open={measurementsOpen}
				onClose={() => setMeasurementsOpen(false)}
				selectedSize={selectedSize}
			/>

			<DetailsDrawer
				open={detailsOpen}
				onClose={() => setDetailsOpen(false)}
				product={{
					name: product.name,
					description: product.description,
					styleNumber: product.styleNumber,
					categoryName: product.category.name,
				}}
			/>

			<NotifySizeDrawer
				open={notifySize !== null}
				onClose={() => setNotifySize(null)}
				productId={product.id}
				productName={product.name}
				size={notifySize}
			/>

			<Drawer
				open={reserveOpen}
				onClose={() => setReserveOpen(false)}
				title="Book a fitting"
				description="Try the piece on before you buy. Reservations are free."
			>
				{reserveBranch && selectedVariant ? (
					<ReserveSection
						branchId={reserveBranch.branchId}
						variant={{
							id: selectedVariant.id,
							sku: selectedVariant.sku,
							size: selectedVariant.size,
							colour: selectedVariant.colour,
							available: reserveBranch.available,
						}}
					/>
				) : null}
			</Drawer>

			<ProductStickyBar
				visible={showQuickAdd}
				item={wishlistItem}
				variant={
					selectedVariant
						? {
								variantId: selectedVariant.id,
								productName: product.name,
								sku: selectedVariant.sku,
								size: selectedVariant.size,
								colour: selectedVariant.colour,
								unitPriceMinor: price,
								slug: product.slug,
								imageUrl: mainImage?.secureUrl ?? null,
								imageAlt: mainImage?.altText ?? null,
							}
						: null
				}
				imageUrl={mainImage?.secureUrl}
				colour={selectedColour}
			/>
		</div>
	);
}
