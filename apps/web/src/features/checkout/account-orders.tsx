"use client";

import { Button, buttonVariants } from "@jamcas-boutique/ui/components/button";
import {
	Empty,
	EmptyContent,
	EmptyDescription,
	EmptyHeader,
	EmptyMedia,
	EmptyTitle,
} from "@jamcas-boutique/ui/components/empty";
import { Input } from "@jamcas-boutique/ui/components/input";
import { Skeleton } from "@jamcas-boutique/ui/components/skeleton";
import { cn } from "@jamcas-boutique/ui/lib/utils";
import { CheckCircle2, Clock, Search, Store, X } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { useState } from "react";

import { EmptyIllustration } from "@/components/store/empty-illustration";
import { ReturnRequestAction } from "@/features/returns/return-request-action";
import { STORE_INFO } from "@/lib/store-info";

import { getCheckoutErrorMessage } from "./errors";
import {
	formatMoneyMinor,
	formatSaleDateTime,
	formatSaleMonth,
	formatVariant,
} from "./format";
import { SaleStatusBadge } from "./sale-status-badge";
import { isAwaitingPayment, isClosed, SALE_STATUS_LABELS } from "./status";
import type { SaleDetail, SaleStatus } from "./types";
import { useMySales } from "./use-checkout";

const PURCHASE_FILTERS = [
	{ value: "ALL", label: "All" },
	{ value: "PENDING_PAYMENT", label: "Awaiting payment" },
	{ value: "PAID", label: "To collect" },
	{ value: "COMPLETED", label: "Completed" },
	{ value: "CLOSED", label: "Closed" },
] as const;

type PurchaseFilter = (typeof PURCHASE_FILTERS)[number]["value"];

/** Purchases are loaded newest-first, capped by useMySales (50). */
const RECENT_PURCHASE_LIMIT = 50;

const filterChipClass = cn(
	"border-border bg-background inline-flex min-h-11 items-center justify-center gap-1.5 border px-3.5 text-sm transition-colors",
	"hover:bg-muted focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none",
	"aria-pressed:bg-primary aria-pressed:text-primary-foreground aria-pressed:border-primary",
);

const ACCENT_CLASSES: Record<SaleStatus, string> = {
	PENDING_PAYMENT: "border-l-amber-500",
	PAID: "border-l-emerald-500",
	COMPLETED: "border-l-blue-500",
	CANCELLED: "border-l-muted-foreground/40",
	EXPIRED: "border-l-muted-foreground/40",
};

function matchesFilter(sale: SaleDetail, filter: PurchaseFilter): boolean {
	if (filter === "ALL") {
		return true;
	}
	if (filter === "CLOSED") {
		return isClosed(sale.status);
	}
	return sale.status === filter;
}

function matchesSearch(sale: SaleDetail, query: string): boolean {
	const needle = query.trim().toLowerCase();
	if (!needle) {
		return true;
	}
	const fields = [
		sale.reference,
		sale.branch.name,
		SALE_STATUS_LABELS[sale.status],
		...(sale.items ?? []).flatMap((item) => [
			item.productNameSnapshot,
			item.skuSnapshot,
		]),
	];
	return fields.some((field) => field.toLowerCase().includes(needle));
}

function groupByMonth(
	sales: SaleDetail[],
): Array<{ label: string; sales: SaleDetail[] }> {
	const groups = new Map<string, SaleDetail[]>();
	for (const sale of sales) {
		const label = formatSaleMonth(sale.createdAt);
		const group = groups.get(label);
		if (group) {
			group.push(sale);
		} else {
			groups.set(label, [sale]);
		}
	}
	return [...groups.entries()].map(([label, groupSales]) => ({
		label,
		sales: groupSales,
	}));
}

/** The one thing the customer can do next with this purchase, if anything. */
function NextStepPanel({ sale }: { sale: SaleDetail }) {
	if (isAwaitingPayment(sale.status)) {
		const facts = [
			sale.expiresAt
				? `Held until ${formatSaleDateTime(sale.expiresAt)}`
				: null,
			sale.balanceDueMinor > 0
				? `Balance due ${formatMoneyMinor(sale.balanceDueMinor)}`
				: null,
		].filter(Boolean);
		return (
			<div className="flex items-start gap-2.5 border border-amber-500/30 bg-amber-500/5 p-3">
				<Clock
					aria-hidden="true"
					className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400"
				/>
				<p className="text-sm">
					<span className="font-medium">Complete payment</span>
					<span className="text-muted-foreground">
						{" "}
						—{" "}
						{facts.length > 0
							? facts.join(" · ")
							: "open the order to pay and confirm your purchase."}
					</span>
				</p>
			</div>
		);
	}

	if (sale.status === "PAID") {
		return (
			<div className="flex items-start gap-2.5 border border-emerald-500/30 bg-emerald-500/5 p-3">
				<Store
					aria-hidden="true"
					className="mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400"
				/>
				<p className="text-sm">
					<span className="font-medium">Ready to collect</span>
					<span className="text-muted-foreground">
						{" "}
						— bring your order reference when you collect at {sale.branch.name}.
					</span>
				</p>
			</div>
		);
	}

	if (sale.status === "COMPLETED") {
		return (
			<div className="flex items-start gap-2.5 border border-blue-500/30 bg-blue-500/5 p-3">
				<CheckCircle2
					aria-hidden="true"
					className="mt-0.5 size-4 shrink-0 text-blue-600 dark:text-blue-400"
				/>
				<p className="text-sm">
					<span className="font-medium">Collected</span>
					<span className="text-muted-foreground">
						{" "}
						—{" "}
						{sale.completedAt
							? `completed ${formatSaleDateTime(sale.completedAt)}. Thank you!`
							: "this purchase has been collected. Thank you!"}
					</span>
				</p>
			</div>
		);
	}

	return null;
}

function PurchaseCard({ sale }: { sale: SaleDetail }) {
	const items = sale.items ?? [];
	const itemCount = items.reduce((sum, item) => sum + item.quantity, 0);
	const awaitingPayment = isAwaitingPayment(sale.status);

	return (
		<article
			aria-labelledby={`order-${sale.id}`}
			className={cn(
				"bg-card space-y-3 border border-l-4 p-4",
				ACCENT_CLASSES[sale.status],
				isClosed(sale.status) && "bg-muted/20",
			)}
		>
			<div className="flex flex-wrap items-start justify-between gap-2">
				<div className="space-y-1">
					<h3
						id={`order-${sale.id}`}
						className="font-mono text-sm font-semibold"
					>
						{sale.reference}
					</h3>
					<p className="text-muted-foreground text-xs">
						{formatSaleDateTime(sale.createdAt)} · {sale.branch.name} ·{" "}
						{sale.channel === "POS" ? "In-store" : "Online"}
					</p>
				</div>
				<SaleStatusBadge status={sale.status} />
			</div>

			<NextStepPanel sale={sale} />

			{items.length > 0 ? (
				<ul className="space-y-1.5">
					{items.slice(0, 2).map((item) => (
						<li
							key={item.id}
							className="flex items-baseline justify-between gap-3 text-sm"
						>
							<span className="min-w-0">
								<span className="font-medium">{item.productNameSnapshot}</span>{" "}
								<span className="text-muted-foreground text-xs">
									{formatVariant(item.sizeSnapshot, item.colourSnapshot)} · Qty{" "}
									{item.quantity}
								</span>
							</span>
							{/* Line totals only add information on multi-line purchases;
							    a single line would just repeat the footer total. */}
							{items.length > 1 ? (
								<span className="shrink-0 tabular-nums">
									{formatMoneyMinor(item.lineTotalMinor)}
								</span>
							) : null}
						</li>
					))}
					{items.length > 2 ? (
						<li className="text-muted-foreground text-xs">
							+{items.length - 2} more{" "}
							{items.length - 2 === 1 ? "line" : "lines"} in this purchase
						</li>
					) : null}
				</ul>
			) : null}

			<div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
				<p className="text-muted-foreground text-sm">
					{itemCount} {itemCount === 1 ? "item" : "items"} ·{" "}
					<span className="text-foreground font-semibold tabular-nums">
						{formatMoneyMinor(sale.totalMinor)}
					</span>
				</p>
				<div className="flex flex-wrap gap-2">
					<Link
						href={`/checkout/${sale.reference}` as Route}
						aria-label={`${awaitingPayment ? "Complete payment" : "View order"} for order ${sale.reference}`}
						className={buttonVariants({
							variant: awaitingPayment ? "default" : "outline",
							className: "min-h-11",
						})}
					>
						{awaitingPayment ? "Complete payment" : "View order"}
					</Link>
					<ReturnRequestAction sale={sale} />
				</div>
			</div>
		</article>
	);
}

/** The signed-in customer's purchase history with status and next steps. */
export function AccountOrders() {
	const sales = useMySales();
	const [filter, setFilter] = useState<PurchaseFilter>("ALL");
	const [query, setQuery] = useState("");

	if (sales.isPending) {
		return (
			<div className="space-y-2" role="status" aria-busy="true">
				<span className="sr-only">Loading purchases</span>
				<Skeleton className="h-44 w-full" />
				<Skeleton className="h-44 w-full" />
			</div>
		);
	}

	if (sales.isError) {
		return (
			<div
				role="alert"
				className="border-destructive/40 bg-destructive/5 space-y-3 border p-4"
			>
				<h2 className="text-lg font-semibold">Could not load your purchases</h2>
				<p className="text-muted-foreground text-sm">
					{getCheckoutErrorMessage(sales.error)}
				</p>
				<Button
					variant="outline"
					className="min-h-11"
					onClick={() => sales.refetch()}
				>
					Try again
				</Button>
			</div>
		);
	}

	const allSales = sales.data ?? [];

	if (allSales.length === 0) {
		return (
			<Empty className="border">
				<EmptyHeader>
					<EmptyMedia>
						<EmptyIllustration kind="purchases" />
					</EmptyMedia>
					<EmptyTitle>No purchases yet</EmptyTitle>
					<EmptyDescription>
						When you check out online or buy in-store, your purchases will
						appear here.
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

	const awaitingCount = allSales.filter((sale) =>
		isAwaitingPayment(sale.status),
	).length;
	const filtered = allSales.filter(
		(sale) => matchesFilter(sale, filter) && matchesSearch(sale, query),
	);
	const groups = groupByMonth(filtered);
	const hasActiveSearch = filter !== "ALL" || query.trim().length > 0;

	function clearSearchAndFilters() {
		setFilter("ALL");
		setQuery("");
	}

	return (
		<div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-8">
			{/* Search, filters and review live in a sticky sidebar on large
			    screens (using the space beside the list) and stack above the
			    list on smaller screens. */}
			<aside
				aria-label="Search, filter and help"
				className="order-1 space-y-4 lg:sticky lg:top-28 lg:order-2"
			>
				<section
					aria-labelledby="purchase-find-heading"
					className="bg-card space-y-3 border p-4"
				>
					<h2 id="purchase-find-heading" className="text-sm font-semibold">
						Find a purchase
					</h2>
					<div>
						<label htmlFor="purchase-search" className="sr-only">
							Search your purchases
						</label>
						<div className="relative">
							<Search
								aria-hidden="true"
								className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
							/>
							<Input
								id="purchase-search"
								type="search"
								value={query}
								onChange={(event) => setQuery(event.target.value)}
								placeholder="Search by reference, piece or branch…"
								className="h-11 pl-9 text-sm [&::-webkit-search-cancel-button]:hidden"
							/>
							{query ? (
								<button
									type="button"
									aria-label="Clear search"
									onClick={() => setQuery("")}
									className="text-muted-foreground hover:text-foreground focus-visible:ring-ring absolute top-1/2 right-1 inline-flex min-h-11 min-w-11 -translate-y-1/2 items-center justify-center focus-visible:ring-2 focus-visible:outline-none"
								>
									<X aria-hidden="true" className="size-4" />
								</button>
							) : null}
						</div>
					</div>

					<fieldset className="flex flex-wrap gap-2">
						<legend className="sr-only">Filter purchases by status</legend>
						{PURCHASE_FILTERS.map(({ value, label }) => (
							<button
								key={value}
								type="button"
								aria-pressed={filter === value}
								className={filterChipClass}
								onClick={() => setFilter(value)}
							>
								{label}
								<span className="tabular-nums opacity-70" aria-hidden="true">
									(
									{allSales.filter((sale) => matchesFilter(sale, value)).length}
									)
								</span>
							</button>
						))}
					</fieldset>

					{hasActiveSearch ? (
						<p aria-live="polite" className="text-muted-foreground text-sm">
							Showing {filtered.length} of {allSales.length}{" "}
							{allSales.length === 1 ? "purchase" : "purchases"}
						</p>
					) : null}
					{allSales.length >= RECENT_PURCHASE_LIMIT ? (
						<p className="text-muted-foreground text-xs">
							Search and filters cover your {RECENT_PURCHASE_LIMIT} most recent
							purchases.
						</p>
					) : null}
				</section>

				{awaitingCount > 0 && filter !== "PENDING_PAYMENT" ? (
					<section
						aria-labelledby="purchase-review-heading"
						className="space-y-3 border border-amber-500/40 bg-amber-500/10 p-4"
					>
						<h2
							id="purchase-review-heading"
							className="flex items-center gap-2 text-sm font-semibold"
						>
							<Clock
								aria-hidden="true"
								className="size-4 shrink-0 text-amber-600 dark:text-amber-400"
							/>
							Awaiting payment
						</h2>
						<p className="text-sm">
							<strong>
								{awaitingCount} {awaitingCount === 1 ? "purchase" : "purchases"}
							</strong>{" "}
							— complete payment before your hold expires.
						</p>
						<Button
							type="button"
							variant="outline"
							className="min-h-11 w-full"
							onClick={() => setFilter("PENDING_PAYMENT")}
						>
							Review awaiting payment
						</Button>
					</section>
				) : null}

				<section
					aria-labelledby="purchase-help-heading"
					className="bg-muted/30 space-y-2 border p-4"
				>
					<h2 id="purchase-help-heading" className="text-sm font-semibold">
						Collecting & help
					</h2>
					<p className="text-muted-foreground text-sm">
						Bring your order reference when you collect at the branch shown on
						the purchase.
					</p>
					<p className="text-sm">
						<a
							href={STORE_INFO.whatsappUrl}
							target="_blank"
							rel="noreferrer"
							className="underline underline-offset-4"
						>
							WhatsApp us
						</a>{" "}
						·{" "}
						<Link
							href="/account/returns"
							className="underline underline-offset-4"
						>
							Your returns
						</Link>
					</p>
				</section>
			</aside>

			<div className="order-2 min-w-0 space-y-6 lg:order-1">
				{filtered.length === 0 ? (
					<Empty className="border">
						<EmptyHeader>
							<EmptyTitle>No purchases match your search</EmptyTitle>
							<EmptyDescription>
								Try a different reference, piece name, or status filter.
							</EmptyDescription>
						</EmptyHeader>
						<EmptyContent>
							<Button
								type="button"
								variant="outline"
								className="min-h-11"
								onClick={clearSearchAndFilters}
							>
								Clear search and filters
							</Button>
						</EmptyContent>
					</Empty>
				) : (
					groups.map((group) => {
						const headingId = `purchases-${group.label
							.toLowerCase()
							.replace(/[^a-z0-9]+/g, "-")}`;
						return (
							<section key={group.label} aria-labelledby={headingId}>
								<h2
									id={headingId}
									className="text-muted-foreground text-sm font-semibold tracking-wide uppercase"
								>
									{group.label}
								</h2>
								<ul className="mt-3 space-y-3">
									{group.sales.map((sale) => (
										<li key={sale.id}>
											<PurchaseCard sale={sale} />
										</li>
									))}
								</ul>
							</section>
						);
					})
				)}
			</div>
		</div>
	);
}
