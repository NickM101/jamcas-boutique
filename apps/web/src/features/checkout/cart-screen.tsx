"use client";

import { Button, buttonVariants } from "@jamcas-boutique/ui/components/button";
import {
	Empty,
	EmptyContent,
	EmptyDescription,
	EmptyHeader,
	EmptyTitle,
} from "@jamcas-boutique/ui/components/empty";
import { Skeleton } from "@jamcas-boutique/ui/components/skeleton";
import Link from "next/link";

import { useCart } from "./cart-context";
import { formatMoneyMinor, formatVariant } from "./format";

/** The customer's bag: quantities, line totals and the way to checkout. */
export function CartScreen() {
	const cart = useCart();

	if (!cart.hydrated) {
		return (
			<div className="space-y-2" role="status" aria-busy="true">
				<span className="sr-only">Loading your bag</span>
				<Skeleton className="h-24 w-full" />
				<Skeleton className="h-24 w-full" />
			</div>
		);
	}

	if (cart.items.length === 0) {
		return (
			<Empty className="border">
				<EmptyHeader>
					<EmptyTitle>Your bag is empty</EmptyTitle>
					<EmptyDescription>
						Browse the catalogue and add the pieces you like. You can reserve a
						fitting or check out online.
					</EmptyDescription>
				</EmptyHeader>
				<EmptyContent>
					<Link href="/" className={buttonVariants({ className: "min-h-11" })}>
						Browse the shop
					</Link>
				</EmptyContent>
			</Empty>
		);
	}

	return (
		<div className="space-y-4">
			<p className="text-muted-foreground text-sm" aria-live="polite">
				{cart.itemCount} {cart.itemCount === 1 ? "item" : "items"} in your bag
			</p>

			<ul className="space-y-3">
				{cart.items.map((item) => (
					<li key={item.variantId}>
						<article
							aria-labelledby={`cart-line-${item.variantId}`}
							className="space-y-3 border p-3"
						>
							<div className="flex flex-wrap items-start justify-between gap-2">
								<div className="space-y-0.5">
									<h2
										id={`cart-line-${item.variantId}`}
										className="text-sm font-medium"
									>
										{item.productName}
									</h2>
									<p className="text-muted-foreground text-xs">
										{formatVariant(item.size, item.colour)} · {item.sku}
									</p>
									{item.branchHint ? (
										<p className="text-muted-foreground text-xs">
											Browsed at {item.branchHint}
										</p>
									) : null}
								</div>
								<p className="text-sm font-medium">
									{formatMoneyMinor(item.unitPriceMinor * item.quantity)}
								</p>
							</div>

							<div className="flex flex-wrap items-center justify-between gap-2">
								<div className="flex items-center gap-2">
									<span className="text-muted-foreground text-xs">
										Quantity
									</span>
									<Button
										type="button"
										variant="outline"
										size="icon"
										className="size-11"
										aria-label={`Decrease quantity of ${item.productName}`}
										disabled={item.quantity <= 1}
										onClick={() =>
											cart.updateQuantity(item.variantId, item.quantity - 1)
										}
									>
										−
									</Button>
									<output
										aria-label={`Quantity of ${item.productName}`}
										className="min-w-8 text-center text-sm"
									>
										{item.quantity}
									</output>
									<Button
										type="button"
										variant="outline"
										size="icon"
										className="size-11"
										aria-label={`Increase quantity of ${item.productName}`}
										onClick={() =>
											cart.updateQuantity(item.variantId, item.quantity + 1)
										}
									>
										+
									</Button>
								</div>
								<Button
									type="button"
									variant="ghost"
									className="min-h-11"
									aria-label={`Remove ${item.productName} from bag`}
									onClick={() => cart.removeItem(item.variantId)}
								>
									Remove
								</Button>
							</div>
						</article>
					</li>
				))}
			</ul>

			<div className="space-y-3 border p-3">
				<div className="flex items-center justify-between text-sm">
					<span className="text-muted-foreground">Subtotal</span>
					<span className="text-base font-semibold">
						{formatMoneyMinor(cart.subtotalMinor)}
					</span>
				</div>
				<p className="text-muted-foreground text-xs">
					Delivery is not available. Collect your order at your chosen branch.
				</p>
				<Link
					href="/checkout"
					className={buttonVariants({
						size: "lg",
						className: "min-h-11 w-full",
					})}
				>
					Go to checkout
				</Link>
				<Button
					type="button"
					variant="ghost"
					className="min-h-11 w-full"
					onClick={() => cart.clearCart()}
				>
					Clear bag
				</Button>
			</div>
		</div>
	);
}
