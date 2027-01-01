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
import {
	ArrowLeft,
	CalendarX,
	CheckCircle2,
	Clock,
	CreditCard,
	Store,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { ProductImage } from "@/components/store/product-image";
import { formatPoints } from "@/features/loyalty/format";
import { ReturnRequestAction } from "@/features/returns/return-request-action";
import { productPath } from "@/lib/product-url";
import { STORE_INFO } from "@/lib/store-info";
import { isMockPaymentAttempt } from "./checkout-session";
import { getCheckoutErrorMessage } from "./errors";
import { formatMoneyMinor, formatSaleDateTime, formatVariant } from "./format";
import { SaleStatusBadge } from "./sale-status-badge";
import {
	isAwaitingPayment,
	isClosed,
	isFulfilled,
	PAYMENT_METHOD_LABELS,
	PAYMENT_STATUS_LABELS,
} from "./status";
import type { ConfirmPaymentOutcome, SaleDetail } from "./types";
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
	FAILED: "The payment failed. You can try again or cancel the purchase.",
	IGNORED:
		"This purchase can no longer be paid because it expired or was cancelled.",
};

function SummaryRow({
	label,
	value,
	strong = false,
}: {
	label: string;
	value: string;
	strong?: boolean;
}) {
	return (
		<div className="flex items-baseline justify-between gap-3 text-sm">
			<dt className="text-muted-foreground">{label}</dt>
			<dd className={strong ? "font-semibold tabular-nums" : "tabular-nums"}>
				{value}
			</dd>
		</div>
	);
}

/** Recorded payments for this purchase, newest shape first as returned. */
function PaymentsSection({ sale }: { sale: SaleDetail }) {
	if (!sale.payments || sale.payments.length === 0) {
		return null;
	}

	return (
		<section
			aria-labelledby="purchase-payments-heading"
			className="bg-card space-y-3 border p-4"
		>
			<h2
				id="purchase-payments-heading"
				className="flex items-center gap-2 text-base font-semibold"
			>
				<CreditCard aria-hidden="true" className="size-4 shrink-0" />
				Payments
			</h2>
			<ul className="space-y-2">
				{sale.payments.map((payment) => {
					const when = payment.paidAt ?? payment.createdAt;
					return (
						<li
							key={payment.id}
							className="flex flex-wrap items-baseline justify-between gap-2 text-sm"
						>
							<span>
								<span className="font-medium">
									{PAYMENT_METHOD_LABELS[payment.method] ?? payment.method}
								</span>
								{payment.status ? (
									<span className="text-muted-foreground">
										{" "}
										· {PAYMENT_STATUS_LABELS[payment.status]}
										{when ? ` · ${formatSaleDateTime(when)}` : ""}
									</span>
								) : null}
							</span>
							<span className="shrink-0 tabular-nums">
								{formatMoneyMinor(payment.amountMinor)}
							</span>
						</li>
					);
				})}
			</ul>
		</section>
	);
}

/**
 * Purchase confirmation and detail view for one sale reference.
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
				<span className="sr-only">Loading purchase</span>
				<Skeleton className="h-10 w-2/3" />
				<Skeleton className="h-40 w-full" />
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
				<h1 className="text-lg font-semibold">
					We couldn’t load that purchase
				</h1>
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
						className={buttonVariants({
							variant: "ghost",
							className: "min-h-11",
						})}
					>
						My purchases
					</Link>
				</div>
			</div>
		);
	}

	if (!sale.data) {
		return (
			<Empty className="border">
				<EmptyHeader>
					<EmptyTitle>Purchase not found</EmptyTitle>
					<EmptyDescription>
						We couldn’t find a purchase with reference {reference} on your
						account.
					</EmptyDescription>
				</EmptyHeader>
				<EmptyContent>
					<Link
						href="/account/orders"
						className={buttonVariants({ className: "min-h-11" })}
					>
						View my purchases
					</Link>
				</EmptyContent>
			</Empty>
		);
	}

	const detail = sale.data;
	const outcome = confirmPayment.data?.outcome;
	const loyaltyPaymentMinor = (detail.payments ?? [])
		.filter((payment) => payment.method === "LOYALTY")
		.reduce((sum, payment) => sum + payment.amountMinor, 0);
	const loyaltyValueMinor = Math.max(
		loyaltyPaymentMinor,
		detail.loyaltyValueMinor ?? 0,
	);
	const loyaltyPoints =
		detail.loyaltyPointsRequested > 0 ? detail.loyaltyPointsRequested : null;
	// A pending sale holds the points without a LOYALTY payment yet; a closed
	// sale has released them, so only settled or awaiting-payment sales show it.
	const loyaltyVisible =
		loyaltyPaymentMinor > 0 ||
		(isAwaitingPayment(detail.status) && loyaltyValueMinor > 0);
	const amountPayableMinor = Math.max(0, detail.totalMinor - loyaltyValueMinor);
	// What is still to pay now: the API balance, less any loyalty value that
	// is only reserved (not yet settled as a LOYALTY payment) on a pending sale.
	const balanceMinor =
		typeof detail.balanceDueMinor === "number"
			? detail.balanceDueMinor
			: detail.totalMinor;
	const amountDueMinor = Math.max(
		0,
		balanceMinor -
			(loyaltyVisible && loyaltyPaymentMinor === 0 ? loyaltyValueMinor : 0),
	);
	const itemCount = (detail.items ?? []).reduce(
		(sum, item) => sum + item.quantity,
		0,
	);
	const awaitingPayment = isAwaitingPayment(detail.status);

	return (
		<div className="space-y-5">
			<Link
				href="/account/orders"
				className={buttonVariants({
					variant: "ghost",
					className: "min-h-11 -ml-3 gap-1.5",
				})}
			>
				<ArrowLeft aria-hidden="true" className="size-4" />
				My purchases
			</Link>

			<header className="space-y-1.5">
				<p className="text-muted-foreground text-xs tracking-wide uppercase">
					Purchase
				</p>
				<h1 className="font-mono text-xl font-semibold break-all">
					{detail.reference}
				</h1>
				<div className="flex flex-wrap items-center gap-2">
					<SaleStatusBadge status={detail.status} />
					<span className="text-muted-foreground text-xs">
						Placed {formatSaleDateTime(detail.createdAt)} ·{" "}
						{detail.channel === "POS" ? "In-store" : "Online"}
					</span>
				</div>
			</header>

			{awaitingPayment ? (
				<section
					aria-labelledby="payment-heading"
					className="space-y-3 border border-l-4 border-amber-500/40 bg-amber-500/5 p-4"
				>
					<h2
						id="payment-heading"
						className="flex items-center gap-2 text-lg font-semibold"
					>
						<Clock
							aria-hidden="true"
							className="size-5 shrink-0 text-amber-600 dark:text-amber-400"
						/>
						Complete payment
					</h2>
					{detail.expiresAt ? (
						<p className="text-sm">
							<span className="text-muted-foreground">Held until </span>
							{formatSaleDateTime(detail.expiresAt)}
						</p>
					) : null}
					<p className="text-sm">
						<span className="text-muted-foreground">Amount due </span>
						<span className="text-base font-semibold tabular-nums">
							{formatMoneyMinor(amountDueMinor)}
						</span>
					</p>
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
								Cancel this purchase? The items held for you will be released.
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
									Keep purchase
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
							Cancel purchase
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
					className={
						detail.status === "COMPLETED"
							? "space-y-2 border border-l-4 border-blue-500/40 bg-blue-500/5 p-4"
							: "space-y-2 border border-l-4 border-emerald-500/40 bg-emerald-500/5 p-4"
					}
				>
					<h2
						id="paid-heading"
						className="flex items-center gap-2 text-lg font-semibold"
					>
						{detail.status === "COMPLETED" ? (
							<>
								<CheckCircle2
									aria-hidden="true"
									className="size-5 shrink-0 text-blue-600 dark:text-blue-400"
								/>
								Order completed
							</>
						) : (
							<>
								<Store
									aria-hidden="true"
									className="size-5 shrink-0 text-emerald-600 dark:text-emerald-400"
								/>
								Payment received
							</>
						)}
					</h2>
					{detail.status === "COMPLETED" ? (
						<>
							<p className="text-sm">
								This purchase has been collected. Thank you!
							</p>
							{detail.completedAt ? (
								<p className="text-muted-foreground text-sm">
									Completed {formatSaleDateTime(detail.completedAt)}
								</p>
							) : null}
						</>
					) : (
						<>
							<p className="text-sm">
								Thank you. Bring your order reference when you collect.
							</p>
							<p className="text-sm">
								<span className="text-muted-foreground">Collect at: </span>
								Jamcas Boutique, Chuka
							</p>
						</>
					)}
				</section>
			) : null}

			{isClosed(detail.status) ? (
				<section
					aria-labelledby="closed-heading"
					className="bg-muted/20 space-y-2 border p-4"
				>
					<h2
						id="closed-heading"
						className="flex items-center gap-2 text-lg font-semibold"
					>
						<CalendarX
							aria-hidden="true"
							className="text-muted-foreground size-5 shrink-0"
						/>
						{detail.status === "EXPIRED"
							? "This purchase expired"
							: "This purchase was cancelled"}
					</h2>
					<p className="text-muted-foreground text-sm">
						{detail.status === "EXPIRED"
							? "The payment hold expired and the items were released. You can place a new purchase."
							: "The held items were released. You can place a new purchase."}
					</p>
					<Link href="/" className={buttonVariants({ className: "min-h-11" })}>
						Back to the catalogue
					</Link>
				</section>
			) : null}

			<div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-8">
				<div className="order-2 min-w-0 space-y-6 lg:order-1">
					<section
						aria-labelledby="order-items-heading"
						className="bg-card space-y-3 border p-4"
					>
						<h2 id="order-items-heading" className="text-base font-semibold">
							Items
						</h2>
						<ul className="space-y-3">
							{(detail.items ?? []).map((item) => (
								<li key={item.id} className="flex items-start gap-3 text-sm">
									<div className="bg-muted w-16 shrink-0 overflow-hidden sm:w-20">
										<ProductImage
											image={item.image ?? null}
											name={item.productNameSnapshot}
										/>
									</div>
									<div className="min-w-0 flex-1">
										{item.productSlug ? (
											<Link
												href={productPath(item.productSlug)}
												className="font-medium hover:underline"
											>
												{item.productNameSnapshot}
											</Link>
										) : (
											<p className="font-medium">{item.productNameSnapshot}</p>
										)}
										<p className="text-muted-foreground text-xs">
											{formatVariant(item.sizeSnapshot, item.colourSnapshot)} ·
											Qty {item.quantity}
										</p>
										<p className="text-muted-foreground text-xs">
											{item.skuSnapshot}
										</p>
									</div>
									<p className="shrink-0 font-medium tabular-nums">
										{formatMoneyMinor(item.lineTotalMinor)}
									</p>
								</li>
							))}
						</ul>
					</section>

					<PaymentsSection sale={detail} />

					<ReturnRequestAction
						sale={detail}
						className="min-h-11 w-full sm:w-auto"
					/>
				</div>

				<aside
					aria-label="Purchase summary and collection"
					className="order-1 space-y-4 lg:sticky lg:top-28 lg:order-2"
				>
					<section
						aria-labelledby="purchase-summary-heading"
						className="bg-card space-y-3 border p-4"
					>
						<h2 id="purchase-summary-heading" className="text-sm font-semibold">
							Summary
						</h2>
						<dl className="space-y-2">
							<div className="flex items-baseline justify-between gap-3 text-sm">
								<dt className="text-muted-foreground">Reference</dt>
								<dd className="font-mono text-xs font-medium break-all">
									{detail.reference}
								</dd>
							</div>
							<SummaryRow
								label="Placed"
								value={formatSaleDateTime(detail.createdAt)}
							/>
							<SummaryRow
								label="Type"
								value={detail.channel === "POS" ? "In-store" : "Online"}
							/>
							<SummaryRow
								label="Items"
								value={`${itemCount} ${itemCount === 1 ? "item" : "items"}`}
							/>
						</dl>
						<dl className="space-y-2 border-t pt-3">
							{typeof detail.subtotalMinor === "number" ? (
								<SummaryRow
									label="Subtotal"
									value={formatMoneyMinor(detail.subtotalMinor)}
								/>
							) : null}
							{typeof detail.discountMinor === "number" &&
							detail.discountMinor > 0 ? (
								<SummaryRow
									label="Discount"
									value={`-${formatMoneyMinor(detail.discountMinor)}`}
								/>
							) : null}
							<SummaryRow
								label={loyaltyVisible ? "Merchandise total" : "Total"}
								value={formatMoneyMinor(detail.totalMinor)}
								strong={!awaitingPayment && !loyaltyVisible}
							/>
							{loyaltyVisible ? (
								<SummaryRow
									label={`Loyalty points${loyaltyPoints ? ` (${formatPoints(loyaltyPoints)} pts)` : ""}${loyaltyPaymentMinor > 0 ? "" : " (reserved)"}`}
									value={`-${formatMoneyMinor(loyaltyValueMinor)}`}
								/>
							) : null}
							{awaitingPayment ? (
								<div className="border-t pt-2">
									<SummaryRow
										label="Amount due"
										value={formatMoneyMinor(amountDueMinor)}
										strong
									/>
								</div>
							) : loyaltyVisible ? (
								<div className="border-t pt-2">
									<SummaryRow
										label="Amount payable"
										value={formatMoneyMinor(amountPayableMinor)}
										strong
									/>
								</div>
							) : null}
						</dl>
					</section>

					{!isClosed(detail.status) ? (
						<section
							aria-labelledby="purchase-collection-heading"
							className="bg-muted/30 space-y-2 border p-4"
						>
							<h2
								id="purchase-collection-heading"
								className="text-sm font-semibold"
							>
								Collecting your purchase
							</h2>
							<p className="text-muted-foreground text-sm">
								Bring your order reference when you collect at Jamcas Boutique,
								Chuka.
							</p>
							<p className="text-sm">
								Need help?{" "}
								<a
									href={STORE_INFO.whatsappUrl}
									target="_blank"
									rel="noreferrer"
									className="underline underline-offset-4"
								>
									WhatsApp us
								</a>
							</p>
						</section>
					) : null}
				</aside>
			</div>
		</div>
	);
}
