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
import { Minus, Plus, X } from "lucide-react";
import Link from "next/link";

import { ProductImage } from "@/components/store/product-image";
import { WishlistButton } from "@/features/wishlist/wishlist-button";
import { authClient } from "@/lib/auth-client";
import { signInPath } from "@/lib/auth-redirect";
import { productPath } from "@/lib/product-url";

import { useCart } from "./cart-context";
import { formatMoneyMinor } from "./format";
import type { CartItem } from "./types";

/** One bag line: photo with remove overlay, name, price, quantity and variant. */
function CartLine({ item }: { item: CartItem }) {
	const cart = useCart();
	const lineTotalMinor = item.unitPriceMinor * item.quantity;
	const image = item.imageUrl
		? { secureUrl: item.imageUrl, altText: item.imageAlt ?? null }
		: null;

	return (
		<article aria-labelledby={`cart-line-${item.variantId}`}>
			<div className="relative">
				{item.slug ? (
					<Link
						href={productPath(item.slug)}
						aria-label={`View ${item.productName}`}
						className="focus-visible:ring-ring block focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
					>
						<ProductImage image={image} name={item.productName} />
					</Link>
				) : (
					<ProductImage image={image} name={item.productName} />
				)}
				<Button
					type="button"
					variant="ghost"
					size="icon"
					className="bg-background hover:bg-muted absolute top-2 right-2 size-11 rounded-none shadow-sm"
					aria-label={`Remove ${item.productName} from bag`}
					onClick={() => cart.removeItem(item.variantId)}
				>
					<X aria-hidden="true" className="size-4" />
				</Button>
			</div>

			<div className="pt-3">
				<div className="flex items-start justify-between gap-2">
					<h2
						id={`cart-line-${item.variantId}`}
						className="text-sm leading-snug font-medium"
					>
						{item.slug ? (
							<Link
								href={productPath(item.slug)}
								className="focus-visible:ring-ring rounded-sm hover:underline focus-visible:ring-2 focus-visible:outline-none"
							>
								{item.productName}
							</Link>
						) : (
							item.productName
						)}
					</h2>
					{item.slug ? (
						<WishlistButton
							className="-mt-2.5 -mr-2 size-11 shrink-0 border-0 bg-transparent shadow-none backdrop-blur-none hover:bg-transparent"
							item={{
								slug: item.slug,
								name: item.productName,
								imageUrl: item.imageUrl ?? null,
								imageAlt: item.imageAlt ?? null,
								priceMinor: item.unitPriceMinor,
							}}
						/>
					) : null}
				</div>

				<p className="text-sm">
					{formatMoneyMinor(item.unitPriceMinor)}
					{item.quantity > 1 ? (
						<span className="text-muted-foreground">
							{" "}
							· {formatMoneyMinor(lineTotalMinor)}
						</span>
					) : null}
				</p>

				<div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1">
					<div className="flex items-center">
						<Button
							type="button"
							variant="ghost"
							size="icon"
							className="hover:bg-muted size-11 rounded-full"
							aria-label={`Decrease quantity of ${item.productName}`}
							disabled={item.quantity <= 1}
							onClick={() =>
								cart.updateQuantity(item.variantId, item.quantity - 1)
							}
						>
							<Minus aria-hidden="true" className="size-4" />
						</Button>
						<output
							aria-label={`Quantity of ${item.productName}`}
							className="min-w-6 text-center text-sm"
						>
							{item.quantity}
						</output>
						<Button
							type="button"
							variant="ghost"
							size="icon"
							className="hover:bg-muted size-11 rounded-full"
							aria-label={`Increase quantity of ${item.productName}`}
							onClick={() =>
								cart.updateQuantity(item.variantId, item.quantity + 1)
							}
						>
							<Plus aria-hidden="true" className="size-4" />
						</Button>
					</div>
					<p className="text-sm">
						<span className="font-semibold">{item.size ?? "One size"}</span>
						{item.colour ? (
							<span className="text-muted-foreground"> · {item.colour}</span>
						) : null}
					</p>
				</div>
			</div>
		</article>
	);
}

/**
 * The customer's bag.
 *
 * Large photo tiles in a grid on the left, a plain summary column on the
 * right on wide screens (stacked below the tiles on small screens). There is
 * no delivery charge or promotional-code backend, so the summary states the
 * merchandise total and collection at the boutique instead of inventing fees.
 */
export function CartScreen() {
	const cart = useCart();
	const { data: session, isPending: sessionPending } = authClient.useSession();

	const heading = (
		<h1 className="text-lg font-bold tracking-wide uppercase sm:text-xl">
			Shopping bag
			{cart.hydrated && cart.items.length > 0 ? ` (${cart.itemCount})` : ""}
		</h1>
	);

	if (!cart.hydrated) {
		return (
			<div role="status" aria-busy="true">
				{heading}
				<span className="sr-only">Loading your bag</span>
				<div className="mt-6 grid gap-10 lg:grid-cols-[minmax(0,1fr)_320px]">
					<div className="grid grid-cols-2 gap-x-3 gap-y-8 sm:gap-x-4 lg:grid-cols-3">
						<Skeleton className="aspect-3/4 w-full rounded-none" />
						<Skeleton className="aspect-3/4 w-full rounded-none" />
						<Skeleton className="aspect-3/4 w-full rounded-none" />
					</div>
					<Skeleton className="h-40 w-full rounded-none" />
				</div>
			</div>
		);
	}

	if (cart.items.length === 0) {
		return (
			<div className="space-y-6">
				{heading}
				<Empty className="border">
					<EmptyHeader>
						<EmptyTitle>Your bag is empty</EmptyTitle>
						<EmptyDescription>
							Browse the catalogue and add the pieces you like. You can reserve
							a fitting or check out online.
						</EmptyDescription>
					</EmptyHeader>
					<EmptyContent>
						<Link
							href="/"
							className={buttonVariants({ className: "min-h-11" })}
						>
							Browse the shop
						</Link>
					</EmptyContent>
				</Empty>
			</div>
		);
	}

	return (
		<div>
			<div className="flex items-baseline justify-between gap-4">
				{heading}
				<p className="sr-only" aria-live="polite">
					{cart.itemCount} {cart.itemCount === 1 ? "item" : "items"} in your bag
				</p>
			</div>

			<div className="mt-6 grid gap-10 lg:grid-cols-[minmax(0,1fr)_320px] xl:grid-cols-[minmax(0,1fr)_360px]">
				<ul className="grid grid-cols-2 gap-x-3 gap-y-8 self-start sm:gap-x-4 lg:grid-cols-3">
					{cart.items.map((item) => (
						<li key={item.variantId}>
							<CartLine item={item} />
						</li>
					))}
				</ul>

				<aside
					aria-labelledby="bag-summary-heading"
					className="space-y-6 self-start lg:sticky lg:top-24"
				>
					{!session && !sessionPending ? (
						<div className="space-y-1">
							<p className="text-sm">Enjoy a faster shopping experience</p>
							<Link
								href={signInPath("/cart")}
								className="focus-visible:ring-ring inline-block text-sm font-bold tracking-wide uppercase hover:underline focus-visible:ring-2 focus-visible:outline-none"
							>
								Sign in
							</Link>
						</div>
					) : null}

					<div className="space-y-2 text-sm">
						<h2 id="bag-summary-heading" className="sr-only">
							Bag summary
						</h2>
						<div className="flex items-center justify-between">
							<span>Subtotal</span>
							<span>{formatMoneyMinor(cart.subtotalMinor)}</span>
						</div>
						<div className="flex items-center justify-between">
							<span>Collection</span>
							<span className="text-muted-foreground">At the boutique</span>
						</div>
						<div className="flex items-center justify-between border-t pt-2">
							<span className="font-bold tracking-wide uppercase">Total</span>
							<span className="text-base font-bold">
								{formatMoneyMinor(cart.subtotalMinor)}
							</span>
						</div>
						<p className="text-muted-foreground text-xs">
							Collect your order at Jamcas Boutique in Chuka.
						</p>
					</div>

					<div className="space-y-1">
						<Link
							href="/checkout"
							className={buttonVariants({
								size: "lg",
								className:
									"min-h-12 w-full rounded-none tracking-wide uppercase",
							})}
						>
							Checkout
						</Link>
						<Button
							type="button"
							variant="ghost"
							className="text-muted-foreground min-h-11 w-full text-xs hover:underline"
							onClick={() => cart.clearCart()}
						>
							Clear bag
						</Button>
					</div>
				</aside>
			</div>
		</div>
	);
}
