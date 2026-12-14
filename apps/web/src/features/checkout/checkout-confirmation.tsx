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
import { useState } from "react";
import { formatPoints } from "@/features/loyalty/format";
import { ReturnRequestAction } from "@/features/returns/return-request-action";
import { isMockPaymentAttempt } from "./checkout-session";
import { getCheckoutErrorMessage } from "./errors";
import { formatMoneyMinor, formatSaleDateTime, formatVariant } from "./format";
import { SaleStatusBadge } from "./sale-status-badge";
import { isAwaitingPayment, isClosed, isFulfilled } from "./status";
import type { ConfirmPaymentOutcome } from "./types";
import {
	useCancelSale,
	useConfirmOnlinePayment,
	useSaleByReference,
} from "./use-checkout";

const OUTCOME_MESSAGES: Record<ConfirmPaymentOutcome, string> = {
	CONFIRMED: "Payment received. Thank you!",
	ALREADY_CONFIRMED: "This payment was already confirmed.",
	PENDING:
		"The payment provider has not confirmed the payment yet. Check again shortly.",
	FAILED: "The payment failed. You can try again or cancel the order.",
	IGNORED:
		"This order can no longer be paid because it expired or was cancelled.",
};

/**
 * Order confirmation and detail view for one sale reference.
 *
 * The customer's own sales list is the lookup source (the API only exposes
 * `get` by sale id), which also keeps branch/customer ownership enforced by
 * the server. Card details are never collected in our UI.
 */
export function CheckoutConfirmation({ reference }: { reference: string }) {
	const sale = useSaleByReference(reference);
	const confirmPayment = useConfirmOnlinePayment();
	const cancelSale = useCancelSale();
	const [confirmingCancel, setConfirmingCancel] = useState(false);
	const mockPayment = isMockPaymentAttempt(reference);

	if (sale.isPending) {
		return (
			<div className="space-y-2" role="status" aria-busy="true">
				<span className="sr-only">Loading order</span>
				<Skeleton className="h-10 w-2/3" />
				<Skeleton className="h-40 w-full" />
			</div>
		);
	}

	if (sale.isError) {
		return (
			<div
				role="alert"
				className="border-destructive/40 bg-destructive/5 space-y-3 border p-4"
			>
				<h1 className="text-lg font-semibold">We couldn’t load that order</h1>
				<p className="text-muted-foreground text-sm">
					{getCheckoutErrorMessage(sale.error)}
				</p>
				<div className="flex flex-wrap gap-2">
					<Button
						type="button"
						variant="outline"
						className="min-h-11"
						onClick={() => sale.refetch()}
					>
						Try again
					</Button>
					<Link
						href="/account/orders"
						className={buttonVariants({ variant: "ghost" })}
					>
						My orders
					</Link>
				</div>
			</div>
		);
	}

	if (!sale.data) {
		return (
			<Empty className="border">
				<EmptyHeader>
					<EmptyTitle>Order not found</EmptyTitle>
					<EmptyDescription>
						We couldn’t find an order with reference {reference} on your
						account.
					</EmptyDescription>
				</EmptyHeader>
				<EmptyContent>
					<Link
						href="/account/orders"
						className={buttonVariants({ className: "min-h-11" })}
					>
						View my orders
					</Link>
				</EmptyContent>
			</Empty>
		);
	}

	const detail = sale.data;
	const outcome = confirmPayment.data?.outcome;
	const loyaltyPaymentMinor = detail.payments
		.filter((payment) => payment.method === "LOYALTY")
		.reduce((sum, payment) => sum + payment.amountMinor, 0);
	const loyaltyValueMinor = Math.max(
		loyaltyPaymentMinor,
		detail.loyaltyValueMinor,
	);
	const loyaltyPoints =
		detail.loyaltyPointsRequested > 0 ? detail.loyaltyPointsRequested : null;
	// A pending sale holds the points without a LOYALTY payment yet; a closed
	// sale has released them, so only settled or awaiting-payment sales show it.
	const loyaltyVisible =
		loyaltyPaymentMinor > 0 ||
		(isAwaitingPayment(detail.status) && loyaltyValueMinor > 0);

	return (
		<div className="space-y-5">
			<header className="space-y-1">
				<p className="text-muted-foreground text-xs tracking-wide uppercase">
					Order
				</p>
				<h1 className="font-mono text-xl font-semibold">{detail.reference}</h1>
				<div className="flex flex-wrap items-center gap-2">
					<SaleStatusBadge status={detail.status} />
					<span className="text-muted-foreground text-xs">
						Placed {formatSaleDateTime(detail.createdAt)}
					</span>
				</div>
			</header>

			{isAwaitingPayment(detail.status) ? (
				<section
					aria-labelledby="payment-heading"
					className="space-y-3 border p-4"
				>
					<h2 id="payment-heading" className="text-lg font-semibold">
						Complete payment
					</h2>
					{detail.expiresAt ? (
						<p className="text-muted-foreground text-sm">
							Your items are held until {formatSaleDateTime(detail.expiresAt)}.
						</p>
					) : null}
					{mockPayment ? (
						<p className="text-sm">
							<strong>Test mode:</strong> the local mock payment provider is in
							use. No card details are needed.
						</p>
					) : (
						<p className="text-muted-foreground text-sm">
							If you have returned from the payment provider, check the payment
							status below. Card details are entered only on the provider’s
							secure page, never on this site.
						</p>
					)}

					<Button
						type="button"
						size="lg"
						className="min-h-11 w-full sm:w-auto"
						disabled={confirmPayment.isPending}
						onClick={() => confirmPayment.mutate({ reference })}
					>
						{confirmPayment.isPending
							? "Checking payment…"
							: mockPayment
								? "Pay now (test mode)"
								: "Check payment status"}
					</Button>

					{outcome ? (
						<p role="status" className="text-sm">
							{OUTCOME_MESSAGES[outcome]}
						</p>
					) : null}
					{confirmPayment.error ? (
						<p role="alert" className="text-destructive text-sm">
							{getCheckoutErrorMessage(confirmPayment.error)}
						</p>
					) : null}

					{confirmingCancel ? (
						<fieldset
							aria-label={`Confirm cancellation of ${detail.reference}`}
							className="space-y-2 border-t pt-3"
						>
							<legend className="sr-only">
								Confirm cancellation of {detail.reference}
							</legend>
							<p className="text-sm">
								Cancel this order? The items held for you will be released.
							</p>
							<div className="flex flex-col gap-2 sm:flex-row">
								<Button
									type="button"
									variant="destructive"
									className="min-h-11"
									disabled={cancelSale.isPending}
									onClick={() =>
										cancelSale.mutate(
											{
												saleId: detail.id,
												reason: "Cancelled by customer",
											},
											{
												onSettled: () => setConfirmingCancel(false),
											},
										)
									}
								>
									{cancelSale.isPending
										? "Cancelling…"
										: "Confirm cancellation"}
								</Button>
								<Button
									type="button"
									variant="outline"
									className="min-h-11"
									disabled={cancelSale.isPending}
									onClick={() => setConfirmingCancel(false)}
								>
									Keep order
								</Button>
							</div>
						</fieldset>
					) : (
						<Button
							type="button"
							variant="ghost"
							className="min-h-11"
							onClick={() => setConfirmingCancel(true)}
						>
							Cancel order
						</Button>
					)}
					{cancelSale.error ? (
						<p role="alert" className="text-destructive text-sm">
							{getCheckoutErrorMessage(cancelSale.error)}
						</p>
					) : null}
				</section>
			) : null}

			{isFulfilled(detail.status) ? (
				<section
					aria-labelledby="paid-heading"
					className="space-y-2 border border-emerald-500/40 bg-emerald-500/5 p-4"
				>
					<h2 id="paid-heading" className="text-lg font-semibold">
						{detail.status === "COMPLETED"
							? "Order completed"
							: "Payment received"}
					</h2>
					{detail.status === "COMPLETED" ? (
						<p className="text-sm">This order has been collected. Thank you!</p>
					) : (
						<>
							<p className="text-sm">
								Thank you. Bring your order reference when you collect.
							</p>
							<p className="text-sm">
								<span className="text-muted-foreground">Collect at: </span>
								{detail.branch.name}, Chuka
							</p>
						</>
					)}
					<Link
						href="/account/orders"
						className={buttonVariants({
							variant: "outline",
							className: "min-h-11",
						})}
					>
						View my orders
					</Link>
				</section>
			) : null}

			{isClosed(detail.status) ? (
				<section
					aria-labelledby="closed-heading"
					className="space-y-2 border p-4"
				>
					<h2 id="closed-heading" className="text-lg font-semibold">
						{detail.status === "EXPIRED"
							? "This order expired"
							: "This order was cancelled"}
					</h2>
					<p className="text-muted-foreground text-sm">
						{detail.status === "EXPIRED"
							? "The payment hold expired and the items were released. You can place a new order."
							: "The held items were released. You can place a new order."}
					</p>
					<Link href="/" className={buttonVariants({ className: "min-h-11" })}>
						Back to the catalogue
					</Link>
				</section>
			) : null}

			<section aria-labelledby="order-items-heading" className="space-y-3">
				<h2 id="order-items-heading" className="text-base font-semibold">
					Items
				</h2>
				<ul className="space-y-2">
					{detail.items.map((item) => (
						<li
							key={item.id}
							className="flex flex-wrap items-start justify-between gap-2 text-sm"
						>
							<div>
								<p className="font-medium">{item.productNameSnapshot}</p>
								<p className="text-muted-foreground text-xs">
									{formatVariant(item.sizeSnapshot, item.colourSnapshot)} · Qty{" "}
									{item.quantity}
								</p>
								<p className="text-muted-foreground text-xs">
									{item.skuSnapshot}
								</p>
							</div>
							<p>{formatMoneyMinor(item.lineTotalMinor)}</p>
						</li>
					))}
				</ul>
				<div className="flex items-center justify-between border-t pt-2 text-sm">
					<span className="text-muted-foreground">
						{loyaltyVisible ? "Merchandise total" : "Total"}
					</span>
					<span
						className={loyaltyVisible ? undefined : "text-base font-semibold"}
					>
						{formatMoneyMinor(detail.totalMinor)}
					</span>
				</div>
				{loyaltyVisible ? (
					<>
						<div className="flex items-center justify-between text-sm">
							<span className="text-muted-foreground">
								Loyalty points
								{loyaltyPoints ? ` (${formatPoints(loyaltyPoints)} pts)` : ""}
								{loyaltyPaymentMinor > 0 ? "" : " (reserved)"}
							</span>
							<span>-{formatMoneyMinor(loyaltyValueMinor)}</span>
						</div>
						<div className="flex items-center justify-between text-sm">
							<span className="text-muted-foreground">Amount payable</span>
							<span className="text-base font-semibold">
								{formatMoneyMinor(
									Math.max(0, detail.totalMinor - loyaltyValueMinor),
								)}
							</span>
						</div>
					</>
				) : null}
				<p className="text-muted-foreground text-xs">
					Collection branch: {detail.branch.name}
				</p>
			</section>

			<ReturnRequestAction sale={detail} />
		</div>
	);
}
