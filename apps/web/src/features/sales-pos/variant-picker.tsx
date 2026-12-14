"use client";

import { Button } from "@jamcas-boutique/ui/components/button";
import {
	Empty,
	EmptyDescription,
	EmptyHeader,
	EmptyTitle,
} from "@jamcas-boutique/ui/components/empty";
import { Input } from "@jamcas-boutique/ui/components/input";
import { Label } from "@jamcas-boutique/ui/components/label";
import { Skeleton } from "@jamcas-boutique/ui/components/skeleton";
import { useId, useState } from "react";

import { getErrorMessage } from "@/app/staff/_lib/errors";
import { formatVariant } from "@/app/staff/_lib/format";
import { formatKes } from "@/lib/money";

import { MAX_LINE_QUANTITY } from "./cart";
import type { CartLine, CatalogueProduct, CatalogueVariant } from "./types";

export type PickedVariant = {
	variantId: string;
	sku: string;
	productName: string;
	size: string | null;
	colour: string | null;
	unitPriceMinor: number;
	available: number;
};

type VariantPickerProps = {
	products: CatalogueProduct[];
	search: string;
	onSearchChange: (value: string) => void;
	isPending: boolean;
	error: unknown;
	onRetry: () => void;
	cartLines: CartLine[];
	onAdd: (variant: PickedVariant, quantity: number) => void;
};

function availableOf(variant: CatalogueVariant): number {
	return variant.availability?.available ?? 0;
}

export function VariantPicker({
	products,
	search,
	onSearchChange,
	isPending,
	error,
	onRetry,
	cartLines,
	onAdd,
}: VariantPickerProps) {
	const searchId = useId();
	const [quantities, setQuantities] = useState<Record<string, string>>({});
	const term = search.trim();

	function quantityFor(variantId: string): string {
		return quantities[variantId] ?? "1";
	}

	function setQuantity(variantId: string, value: string) {
		setQuantities((current) => ({ ...current, [variantId]: value }));
	}

	return (
		<section className="space-y-3" aria-labelledby={`${searchId}-heading`}>
			<div>
				<h2 id={`${searchId}-heading`} className="text-lg font-semibold">
					Find a variant
				</h2>
				<p className="text-muted-foreground text-sm">
					Search by product name or style number, then add the size and colour
					the customer wants.
				</p>
			</div>

			<div className="space-y-2">
				<Label htmlFor={searchId} className="text-sm">
					Search catalogue
				</Label>
				<Input
					id={searchId}
					type="search"
					value={search}
					onChange={(event) => onSearchChange(event.target.value)}
					placeholder="e.g. wrap dress or JC-100"
					className="h-11"
					autoComplete="off"
				/>
				{term.length > 0 && term.length < 2 ? (
					<p className="text-muted-foreground text-xs">
						Type at least two characters to search.
					</p>
				) : null}
			</div>

			{term.length < 2 ? (
				<p className="text-muted-foreground text-sm">
					Start typing to see variants with stock at this branch.
				</p>
			) : isPending ? (
				<div role="status" aria-busy="true" className="space-y-2">
					<Skeleton className="h-20 w-full" />
					<Skeleton className="h-20 w-full" />
				</div>
			) : error ? (
				<div role="alert" className="space-y-2 border p-3 text-sm">
					<p className="text-destructive">{getErrorMessage(error)}</p>
					<Button
						type="button"
						variant="outline"
						className="min-h-11"
						onClick={onRetry}
					>
						Try again
					</Button>
				</div>
			) : products.length === 0 ? (
				<Empty className="border">
					<EmptyHeader>
						<EmptyTitle>No matching products</EmptyTitle>
						<EmptyDescription>
							Nothing in the catalogue matches “{term}”. Try a different name or
							style number.
						</EmptyDescription>
					</EmptyHeader>
				</Empty>
			) : (
				<ul className="space-y-4">
					{products.map((product) => (
						<li key={product.id} className="border p-3">
							<div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
								<h3 className="font-medium">{product.name}</h3>
								<span className="text-muted-foreground text-xs">
									{product.styleNumber}
								</span>
							</div>
							<ul className="space-y-2">
								{product.variants.map((variant) => {
									const available = availableOf(variant);
									const priceMinor =
										variant.priceOverrideMinor ?? product.basePriceMinor;
									const inCart =
										cartLines.find((line) => line.variantId === variant.id)
											?.quantity ?? 0;
									const remaining = Math.max(available - inCart, 0);
									const outOfStock = available <= 0;
									const atLimit = remaining <= 0 || inCart >= MAX_LINE_QUANTITY;
									const quantity = quantityFor(variant.id);
									const quantityNumber = Number(quantity);
									const validQuantity =
										Number.isInteger(quantityNumber) &&
										quantityNumber >= 1 &&
										quantityNumber <= Math.max(remaining, 1);

									return (
										<li
											key={variant.id}
											className="flex flex-wrap items-end justify-between gap-3 border-t pt-2 first:border-t-0 first:pt-0"
										>
											<div className="min-w-0 space-y-0.5 text-sm">
												<p className="font-medium">{variant.sku}</p>
												<p className="text-muted-foreground text-xs">
													{formatVariant(variant.size, variant.colour)} ·{" "}
													{formatKes(priceMinor)}
												</p>
												<p
													className={
														outOfStock
															? "text-destructive text-xs"
															: "text-muted-foreground text-xs"
													}
												>
													{outOfStock
														? "Out of stock at this branch"
														: `${available} available`}
													{inCart > 0 ? ` · ${inCart} in sale` : ""}
												</p>
											</div>
											<div className="flex items-end gap-2">
												<div className="w-20 space-y-1">
													<Label
														htmlFor={`${searchId}-qty-${variant.id}`}
														className="text-xs"
													>
														Qty
													</Label>
													<Input
														id={`${searchId}-qty-${variant.id}`}
														type="number"
														min={1}
														max={Math.max(remaining, 1)}
														step={1}
														inputMode="numeric"
														value={quantity}
														onChange={(event) =>
															setQuantity(variant.id, event.target.value)
														}
														disabled={outOfStock || atLimit}
														className="h-11"
													/>
												</div>
												<Button
													type="button"
													variant="outline"
													className="min-h-11"
													disabled={outOfStock || atLimit || !validQuantity}
													onClick={() => {
														onAdd(
															{
																variantId: variant.id,
																sku: variant.sku,
																productName: product.name,
																size: variant.size,
																colour: variant.colour,
																unitPriceMinor: priceMinor,
																available,
															},
															quantityNumber,
														);
														setQuantity(variant.id, "1");
													}}
													aria-label={`Add ${variant.sku} to sale`}
												>
													Add to sale
												</Button>
											</div>
										</li>
									);
								})}
							</ul>
						</li>
					))}
				</ul>
			)}
		</section>
	);
}
