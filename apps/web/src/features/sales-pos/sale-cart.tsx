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
import { Textarea } from "@jamcas-boutique/ui/components/textarea";
import { useId } from "react";

import { formatVariant } from "@/app/staff/_lib/format";
import { formatKes } from "@/lib/money";

import { cartSubtotalMinor, MAX_LINE_QUANTITY } from "./cart";
import type { CartLine } from "./types";

type SaleCartProps = {
	lines: CartLine[];
	discount: string;
	discountReason: string;
	notes: string;
	discountMinor: number | null;
	discountError: string | null;
	onQuantityChange: (variantId: string, quantity: number) => void;
	onRemove: (variantId: string) => void;
	onDiscountChange: (value: string) => void;
	onDiscountReasonChange: (value: string) => void;
	onNotesChange: (value: string) => void;
};

export function SaleCart({
	lines,
	discount,
	discountReason,
	notes,
	discountMinor,
	discountError,
	onQuantityChange,
	onRemove,
	onDiscountChange,
	onDiscountReasonChange,
	onNotesChange,
}: SaleCartProps) {
	const discountId = useId();
	const reasonId = useId();
	const notesId = useId();

	const subtotalMinor = cartSubtotalMinor(lines);
	const appliedDiscount = discountMinor ?? 0;
	const totalMinor = Math.max(0, subtotalMinor - appliedDiscount);
	const discountActive = appliedDiscount > 0;

	return (
		<section className="space-y-4" aria-labelledby="sale-cart-heading">
			<div>
				<h2 id="sale-cart-heading" className="text-lg font-semibold">
					Sale cart
				</h2>
				<p className="text-muted-foreground text-sm">
					Quantities, order discount and notes. Stock is deducted when the sale
					is created.
				</p>
			</div>

			{lines.length === 0 ? (
				<Empty className="border">
					<EmptyHeader>
						<EmptyTitle>No items in the sale</EmptyTitle>
						<EmptyDescription>
							Search the catalogue above and add a variant to start a sale.
						</EmptyDescription>
					</EmptyHeader>
				</Empty>
			) : (
				<ul className="space-y-2">
					{lines.map((line) => (
						<li key={line.variantId} className="space-y-2 border p-3">
							<div className="flex flex-wrap items-start justify-between gap-2">
								<div className="min-w-0">
									<p className="font-medium">{line.productName}</p>
									<p className="text-muted-foreground text-xs">
										{line.sku} · {formatVariant(line.size, line.colour)} ·{" "}
										{formatKes(line.unitPriceMinor)} each
									</p>
								</div>
								<p
									className="font-medium tabular-nums"
									data-testid={`line-total-${line.sku}`}
								>
									{formatKes(line.unitPriceMinor * line.quantity)}
								</p>
							</div>
							<div className="flex flex-wrap items-end gap-2">
								<div className="w-24 space-y-1">
									<Label
										htmlFor={`cart-qty-${line.variantId}`}
										className="text-xs"
									>
										Quantity
									</Label>
									<Input
										id={`cart-qty-${line.variantId}`}
										type="number"
										min={1}
										max={MAX_LINE_QUANTITY}
										step={1}
										inputMode="numeric"
										value={line.quantity}
										onChange={(event) =>
											onQuantityChange(
												line.variantId,
												Number(event.target.value),
											)
										}
										className="h-11"
									/>
								</div>
								<Button
									type="button"
									variant="outline"
									className="min-h-11"
									onClick={() => onRemove(line.variantId)}
									aria-label={`Remove ${line.sku} from sale`}
								>
									Remove
								</Button>
							</div>
						</li>
					))}
				</ul>
			)}

			<dl className="space-y-1 border p-3 text-sm">
				<div className="flex justify-between gap-4">
					<dt className="text-muted-foreground">Subtotal</dt>
					<dd className="tabular-nums" data-testid="cart-subtotal">
						{formatKes(subtotalMinor)}
					</dd>
				</div>
				{discountActive ? (
					<div className="flex justify-between gap-4">
						<dt className="text-muted-foreground">Discount</dt>
						<dd className="tabular-nums" data-testid="cart-discount">
							-{formatKes(appliedDiscount)}
						</dd>
					</div>
				) : null}
				<div className="flex justify-between gap-4 border-t pt-1 font-semibold">
					<dt>Total</dt>
					<dd className="tabular-nums" data-testid="cart-total">
						{formatKes(totalMinor)}
					</dd>
				</div>
			</dl>

			<div className="grid gap-4 sm:grid-cols-2">
				<div className="space-y-2">
					<Label htmlFor={discountId} className="text-sm">
						Order discount (KES)
					</Label>
					<Input
						id={discountId}
						inputMode="decimal"
						value={discount}
						onChange={(event) => onDiscountChange(event.target.value)}
						placeholder="0"
						aria-invalid={Boolean(discountError)}
						aria-describedby={discountError ? `${discountId}-error` : undefined}
						className="h-11"
					/>
					<p className="text-muted-foreground text-xs">
						Branch discount limits apply. A discount above the limit needs a
						manager or owner.
					</p>
					{discountError ? (
						<p id={`${discountId}-error`} className="text-destructive text-xs">
							{discountError}
						</p>
					) : null}
				</div>

				<div className="space-y-2">
					<Label htmlFor={reasonId} className="text-sm">
						Discount reason{discountActive ? " (required)" : ""}
					</Label>
					<Input
						id={reasonId}
						value={discountReason}
						onChange={(event) => onDiscountReasonChange(event.target.value)}
						maxLength={500}
						placeholder="Why is this discount being given?"
						className="h-11"
					/>
				</div>
			</div>

			<div className="space-y-2">
				<Label htmlFor={notesId} className="text-sm">
					Sale notes (optional)
				</Label>
				<Textarea
					id={notesId}
					value={notes}
					onChange={(event) => onNotesChange(event.target.value)}
					maxLength={1000}
					className="min-h-20"
					placeholder="Anything the next staff member should know"
				/>
			</div>
		</section>
	);
}
