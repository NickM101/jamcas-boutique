"use client";

import { buttonVariants } from "@jamcas-boutique/ui/components/button";
import { Skeleton } from "@jamcas-boutique/ui/components/skeleton";
import { useQuery } from "@tanstack/react-query";
import type { Route } from "next";
import Link from "next/link";
import { permanentRedirect } from "next/navigation";
import { useState } from "react";

import { ProductImage } from "@/components/store/product-image";
import { SizeGuide } from "@/features/catalogue/size-guide";
import { VariantBranchSelector } from "@/features/catalogue/variant-branch-selector";
import { AddToBag } from "@/features/checkout/add-to-bag";
import { useTrackEngagementEvent } from "@/features/engagement/use-engagement";
import { ReserveSection } from "@/features/reservations/reserve-section";
import {
	pickVariantForSelection,
	primaryImage,
	variantPriceMinor,
} from "@/lib/catalogue";
import { formatKes } from "@/lib/money";
import { canonicalProductPath } from "@/lib/product-url";
import { useTRPC } from "@/utils/trpc";

function DetailSkeleton() {
	return (
		<div role="status" aria-busy="true">
			<span className="sr-only">Loading piece</span>
			<div className="grid gap-6 md:grid-cols-2">
				<Skeleton className="aspect-3/4 w-full" />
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
	const branches = useQuery(trpc.catalogue.listBranches.queryOptions());
	const [branchId, setBranchId] = useState<string | undefined>();
	const selectedBranchId = branchId ?? branches.data?.[0]?.id;
	const selectedBranch = branches.data?.find(
		(branch) => branch.id === selectedBranchId,
	);

	const productQuery = useQuery(
		trpc.catalogue.getProduct.queryOptions(
			{
				slug,
				...(selectedBranchId ? { branchId: selectedBranchId } : {}),
			},
			// Keep the page stable while availability refetches for a new branch.
			{ placeholderData: (previous) => previous },
		),
	);

	// One PRODUCT_VIEW per product opened; the hook dedupes re-renders.
	useTrackEngagementEvent(
		productQuery.data
			? { eventType: "PRODUCT_VIEW", productId: productQuery.data.id }
			: null,
	);

	const [selectedVariantId, setSelectedVariantId] = useState<string>();
	const [imageIndex, setImageIndex] = useState(0);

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
	const canReserve =
		!isCheckingAvailability &&
		Boolean(availability && availability.available > 0);
	const mainImage = product.images[imageIndex] ?? primaryImage(product.images);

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
		<div className="space-y-8">
			<div className="grid gap-6 md:grid-cols-2">
				<div className="space-y-2">
					<ProductImage
						image={mainImage}
						name={product.name}
						className="border"
					/>
					{product.images.length > 1 && (
						<fieldset className="flex gap-2 overflow-x-auto">
							<legend className="sr-only">Product images</legend>
							{product.images.map((image, index) => (
								<button
									key={image.id}
									type="button"
									aria-label={`Show image ${index + 1}`}
									aria-pressed={index === imageIndex}
									onClick={() => setImageIndex(index)}
									className="border-border focus-visible:ring-ring aria-pressed:border-primary min-h-11 min-w-11 border focus-visible:ring-2 focus-visible:outline-none"
								>
									{/* biome-ignore lint/performance/noImgElement: thumbnail of an API-provided image URL. */}
									<img
										src={image.secureUrl}
										alt=""
										className="size-16 object-cover"
									/>
								</button>
							))}
						</fieldset>
					)}
				</div>

				<div className="space-y-5">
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

					{product.description && (
						<p className="text-muted-foreground text-sm">
							{product.description}
						</p>
					)}

					<VariantBranchSelector
						variants={activeVariants}
						branches={branches.data ?? []}
						branchId={selectedBranchId}
						onBranchChange={setBranchId}
						size={selectedSize}
						onSizeChange={selectSize}
						colour={selectedColour}
						onColourChange={selectColour}
						isCheckingAvailability={isCheckingAvailability}
					/>

					{selectedVariant ? (
						<AddToBag
							variant={{
								variantId: selectedVariant.id,
								productName: product.name,
								sku: selectedVariant.sku,
								size: selectedVariant.size,
								colour: selectedVariant.colour,
								unitPriceMinor: price,
								branchHint: selectedBranch?.name,
							}}
						/>
					) : null}

					<div className="space-y-2">
						{canReserve && selectedVariant && selectedBranch ? (
							<ReserveSection
								branchId={selectedBranch.id}
								branchName={selectedBranch.name}
								variant={{
									id: selectedVariant.id,
									sku: selectedVariant.sku,
									size: selectedVariant.size,
									colour: selectedVariant.colour,
									available: availability?.available ?? 0,
								}}
							/>
						) : (
							<button
								type="button"
								disabled
								className={buttonVariants({
									size: "lg",
									className: "min-h-11 w-full",
								})}
							>
								Reserve for fitting
							</button>
						)}
						<p className="text-muted-foreground text-xs">
							Checkout online for collection, or reserve a free fitting. Sign in
							to book a fitting. Stock shown is live for the selected branch.
						</p>
					</div>

					{product.occasions.length > 0 && (
						<div className="space-y-2">
							<p className="text-sm font-medium">Styled for</p>
							<div className="flex flex-wrap gap-2">
								{product.occasions.map((occasion) => (
									<Link
										key={occasion.id}
										href={`/occasions/${occasion.slug}` as Route}
										className="border-border hover:bg-muted focus-visible:ring-ring inline-flex min-h-9 items-center border px-3 text-sm focus-visible:ring-2 focus-visible:outline-none"
									>
										{occasion.name}
									</Link>
								))}
							</div>
						</div>
					)}
				</div>
			</div>

			<SizeGuide />
		</div>
	);
}
