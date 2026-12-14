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
import type { Route } from "next";
import Link from "next/link";
import { ReturnRequestAction } from "@/features/returns/return-request-action";
import { getCheckoutErrorMessage } from "./errors";
import { formatMoneyMinor, formatSaleDateTime } from "./format";
import { SaleStatusBadge } from "./sale-status-badge";
import { useMySales } from "./use-checkout";

/** The signed-in customer's order history with status and totals. */
export function AccountOrders() {
	const sales = useMySales();

	if (sales.isPending) {
		return (
			<div className="space-y-2" role="status" aria-busy="true">
				<span className="sr-only">Loading orders</span>
				<Skeleton className="h-32 w-full" />
				<Skeleton className="h-32 w-full" />
			</div>
		);
	}

	if (sales.isError) {
		return (
			<div
				role="alert"
				className="border-destructive/40 bg-destructive/5 space-y-3 border p-4"
			>
				<h2 className="text-lg font-semibold">Could not load your orders</h2>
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

	if (sales.data.length === 0) {
		return (
			<Empty className="border">
				<EmptyHeader>
					<EmptyTitle>No orders yet</EmptyTitle>
					<EmptyDescription>
						When you check out online, your orders will appear here.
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
		<ul className="space-y-4">
			{sales.data.map((sale) => {
				const itemCount = sale.items.reduce(
					(sum, item) => sum + item.quantity,
					0,
				);

				return (
					<li key={sale.id}>
						<article
							aria-labelledby={`order-${sale.id}`}
							className="space-y-3 border p-4"
						>
							<div className="flex flex-wrap items-start justify-between gap-2">
								<div className="space-y-1">
									<h2
										id={`order-${sale.id}`}
										className="font-mono text-sm font-medium"
									>
										{sale.reference}
									</h2>
									<p className="text-muted-foreground text-xs">
										{formatSaleDateTime(sale.createdAt)} · {sale.branch.name}
									</p>
								</div>
								<SaleStatusBadge status={sale.status} />
							</div>

							<div className="flex flex-wrap items-center justify-between gap-2 text-sm">
								<p className="text-muted-foreground">
									{itemCount} {itemCount === 1 ? "item" : "items"}
								</p>
								<p className="font-medium">
									{formatMoneyMinor(sale.totalMinor)}
								</p>
							</div>

							<Link
								href={`/checkout/${sale.reference}` as Route}
								className={buttonVariants({
									variant: "outline",
									className: "min-h-11",
								})}
							>
								View order
							</Link>

							<ReturnRequestAction sale={sale} />
						</article>
					</li>
				);
			})}
		</ul>
	);
}
