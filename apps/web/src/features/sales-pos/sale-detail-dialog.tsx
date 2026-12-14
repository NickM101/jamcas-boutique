"use client";

import { Button } from "@jamcas-boutique/ui/components/button";
import { Skeleton } from "@jamcas-boutique/ui/components/skeleton";

import { Dialog } from "@/app/staff/_components/dialog";
import { StaffErrorState } from "@/app/staff/_components/staff-error-state";
import { isForbidden } from "@/app/staff/_lib/errors";
import { formatDateTime, formatVariant } from "@/app/staff/_lib/format";
import { formatKes } from "@/lib/money";

import { SaleStatusBadge } from "./sale-status-badge";
import { PAYMENT_METHOD_LABELS, SALE_STATUS_LABELS } from "./status";
import { useSaleDetail } from "./use-sales";

type SaleDetailDialogProps = {
	saleId: string | null;
	onClose: () => void;
};

function DetailSkeleton() {
	return (
		<div className="space-y-2">
			<Skeleton className="h-11 w-full" />
			<Skeleton className="h-32 w-full" />
			<Skeleton className="h-11 w-full" />
		</div>
	);
}

export function SaleDetailDialog({ saleId, onClose }: SaleDetailDialogProps) {
	const detailQuery = useSaleDetail(saleId);
	const detail = detailQuery.data;

	return (
		<Dialog
			open={saleId !== null}
			title={detail ? `Sale ${detail.reference}` : "Sale details"}
			description={detail ? detail.branch.name : undefined}
			onClose={onClose}
			footer={
				<Button
					type="button"
					variant="outline"
					className="min-h-11"
					onClick={onClose}
				>
					Close
				</Button>
			}
		>
			{detailQuery.isPending ? (
				<DetailSkeleton />
			) : detailQuery.error ? (
				<StaffErrorState
					error={detailQuery.error}
					title={
						isForbidden(detailQuery.error) ? undefined : "Could not load sale"
					}
					onRetry={
						isForbidden(detailQuery.error)
							? undefined
							: () => detailQuery.refetch()
					}
				/>
			) : detail ? (
				<div className="space-y-5">
					<div className="flex flex-wrap items-center gap-2">
						<SaleStatusBadge status={detail.status} />
						<span className="text-muted-foreground text-xs">
							{detail.channel === "POS" ? "In-store" : "Online"} ·{" "}
							{formatDateTime(detail.createdAt)}
						</span>
					</div>

					<dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
						<div>
							<dt className="text-muted-foreground text-xs">Customer</dt>
							<dd>
								{detail.customerProfile?.fullName ??
									detail.customerProfile?.phone ??
									"Walk-in customer"}
							</dd>
						</div>
						<div>
							<dt className="text-muted-foreground text-xs">Branch</dt>
							<dd>{detail.branch.name}</dd>
						</div>
						<div>
							<dt className="text-muted-foreground text-xs">Total</dt>
							<dd className="tabular-nums">{formatKes(detail.totalMinor)}</dd>
						</div>
						<div>
							<dt className="text-muted-foreground text-xs">Balance</dt>
							<dd className="tabular-nums">
								{formatKes(detail.balanceDueMinor)}
							</dd>
						</div>
					</dl>

					<section className="space-y-2" aria-labelledby="sale-items-heading">
						<h3 id="sale-items-heading" className="text-base font-semibold">
							Items
						</h3>
						<ul className="space-y-2">
							{detail.items.map((item) => (
								<li key={item.id} className="space-y-1 border p-2 text-sm">
									<div className="flex flex-wrap justify-between gap-2">
										<span className="font-medium">
											{item.productNameSnapshot}
										</span>
										<span className="tabular-nums">
											{formatKes(item.lineTotalMinor)}
										</span>
									</div>
									<p className="text-muted-foreground text-xs">
										{item.skuSnapshot} ·{" "}
										{formatVariant(item.sizeSnapshot, item.colourSnapshot)} ·{" "}
										{item.quantity} × {formatKes(item.unitPriceMinor)}
									</p>
									{item.units && item.units.length > 0 ? (
										<p className="text-muted-foreground text-xs">
											Units:{" "}
											{item.units
												.map(
													(unit) =>
														`${unit.serial}${unit.releasedAt ? " (returned)" : ""}`,
												)
												.join(", ")}
										</p>
									) : null}
								</li>
							))}
						</ul>
					</section>

					<section
						className="space-y-2"
						aria-labelledby="sale-payments-heading"
					>
						<h3 id="sale-payments-heading" className="text-base font-semibold">
							Payments
						</h3>
						{detail.payments.length === 0 ? (
							<p className="text-muted-foreground text-sm">
								No payments recorded.
							</p>
						) : (
							<ul className="space-y-1 text-sm">
								{detail.payments.map((payment) => (
									<li
										key={payment.id}
										className="flex flex-wrap justify-between gap-2"
									>
										<span>
											{PAYMENT_METHOD_LABELS[payment.method]} ·{" "}
											{payment.status.toLowerCase()}
											{payment.providerReference
												? ` · ${payment.providerReference}`
												: ""}
										</span>
										<span className="tabular-nums">
											{formatKes(payment.amountMinor)}
										</span>
									</li>
								))}
							</ul>
						)}
					</section>

					<section className="space-y-2" aria-labelledby="sale-history-heading">
						<h3 id="sale-history-heading" className="text-base font-semibold">
							Status history
						</h3>
						<ol className="space-y-3">
							{detail.history.map((entry) => (
								<li key={entry.id} className="border-l-2 pl-3">
									<p className="text-sm font-medium">
										{entry.fromStatus
											? SALE_STATUS_LABELS[entry.fromStatus]
											: "Created"}{" "}
										→ {SALE_STATUS_LABELS[entry.toStatus]}
									</p>
									<p className="text-muted-foreground text-xs">
										{formatDateTime(entry.createdAt)}
									</p>
									{entry.reason ? (
										<p className="text-sm">{entry.reason}</p>
									) : null}
								</li>
							))}
							{detail.history.length === 0 ? (
								<li className="text-muted-foreground text-sm">
									No status changes recorded.
								</li>
							) : null}
						</ol>
					</section>
				</div>
			) : null}
		</Dialog>
	);
}
