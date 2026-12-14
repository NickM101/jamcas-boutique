"use client";

import { Button } from "@jamcas-boutique/ui/components/button";
import {
	Empty,
	EmptyDescription,
	EmptyHeader,
	EmptyTitle,
} from "@jamcas-boutique/ui/components/empty";

import { formatDateTime } from "@/app/staff/_lib/format";
import { formatKes } from "@/lib/money";

import { SaleStatusBadge } from "./sale-status-badge";
import type { SaleDetail } from "./types";

type RecentSalesProps = {
	sales: SaleDetail[];
	onSelect: (sale: SaleDetail) => void;
};

function customerLabel(sale: SaleDetail): string {
	return (
		sale.customerProfile?.fullName ??
		sale.customerProfile?.phone ??
		"Walk-in customer"
	);
}

export function RecentSales({ sales, onSelect }: RecentSalesProps) {
	if (sales.length === 0) {
		return (
			<Empty className="border">
				<EmptyHeader>
					<EmptyTitle>No sales found</EmptyTitle>
					<EmptyDescription>
						No sales match this branch and status yet. Completed POS sales
						appear here.
					</EmptyDescription>
				</EmptyHeader>
			</Empty>
		);
	}

	return (
		<ul className="space-y-3">
			{sales.map((sale) => (
				<li key={sale.id}>
					<article
						aria-labelledby={`sale-${sale.id}`}
						className="space-y-2 border p-3"
					>
						<div className="flex flex-wrap items-start justify-between gap-2">
							<div>
								<h3 id={`sale-${sale.id}`} className="font-medium">
									{sale.reference}
								</h3>
								<p className="text-muted-foreground text-xs">
									{sale.channel === "POS" ? "In-store" : "Online"} ·{" "}
									{customerLabel(sale)} · {formatDateTime(sale.createdAt)}
								</p>
							</div>
							<SaleStatusBadge status={sale.status} />
						</div>
						<div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
							<span className="text-muted-foreground">
								{sale.items.reduce((sum, item) => sum + item.quantity, 0)}{" "}
								item(s)
							</span>
							<span className="tabular-nums">
								{formatKes(sale.totalMinor)}
								{sale.balanceDueMinor > 0
									? ` · ${formatKes(sale.balanceDueMinor)} due`
									: ""}
							</span>
						</div>
						<Button
							type="button"
							variant="outline"
							className="min-h-11"
							onClick={() => onSelect(sale)}
							aria-label={`View sale ${sale.reference}`}
						>
							View details
						</Button>
					</article>
				</li>
			))}
		</ul>
	);
}
