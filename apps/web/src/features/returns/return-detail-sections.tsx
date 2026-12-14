import {
	formatReturnDateTime,
	formatReturnMoney,
	formatReturnVariant,
} from "./format";
import {
	REFUND_METHOD_LABELS,
	REFUND_STATUS_LABELS,
	RETURN_CONDITION_LABELS,
	RETURN_STATUS_LABELS,
} from "./status";
import type { ReturnDetail } from "./types";

/** Shared read-only sections used by the customer and staff return dialogs. */

export function ReturnReasonSection({ detail }: { detail: ReturnDetail }) {
	return (
		<section className="space-y-1" aria-labelledby="return-reason-heading">
			<h3 id="return-reason-heading" className="text-base font-semibold">
				Reason
			</h3>
			<p className="text-sm">{detail.reason}</p>
			{detail.notes ? (
				<p className="text-muted-foreground text-sm">{detail.notes}</p>
			) : null}
		</section>
	);
}

export function ReturnItemsSection({ detail }: { detail: ReturnDetail }) {
	return (
		<section className="space-y-2" aria-labelledby="return-items-heading">
			<h3 id="return-items-heading" className="text-base font-semibold">
				Items
			</h3>
			<ul className="space-y-2">
				{detail.items.map((item) => (
					<li key={item.id} className="space-y-1 border p-3 text-sm">
						<div className="flex flex-wrap items-baseline justify-between gap-2">
							<span className="font-medium">
								{item.saleItem.productNameSnapshot}
							</span>
							<span className="tabular-nums">
								{formatReturnMoney(item.refundMinor)}
							</span>
						</div>
						<p className="text-muted-foreground text-xs">
							{item.saleItem.skuSnapshot} ·{" "}
							{formatReturnVariant(
								item.saleItem.sizeSnapshot,
								item.saleItem.colourSnapshot,
							)}{" "}
							· Qty {item.quantity}
						</p>
						<p className="text-xs">
							<span className="text-muted-foreground">Condition: </span>
							{RETURN_CONDITION_LABELS[item.condition]}
							<span className="text-muted-foreground"> · Restock: </span>
							{item.restock && item.condition === "SELLABLE" ? "Yes" : "No"}
						</p>
						{item.units && item.units.length > 0 ? (
							<p className="text-xs">
								<span className="text-muted-foreground">Units: </span>
								{item.units
									.map(
										(unit) => `${unit.serial} (${unit.status.toLowerCase()})`,
									)
									.join(", ")}
							</p>
						) : null}
					</li>
				))}
				{detail.items.length === 0 ? (
					<li className="text-muted-foreground border p-3 text-sm">
						No items on this return.
					</li>
				) : null}
			</ul>
		</section>
	);
}

export function ReturnRefundsSection({ detail }: { detail: ReturnDetail }) {
	return (
		<section className="space-y-2" aria-labelledby="return-refunds-heading">
			<h3 id="return-refunds-heading" className="text-base font-semibold">
				Refunds
			</h3>
			{detail.refunds.length === 0 ? (
				<p className="text-muted-foreground text-sm">
					No refund has been recorded yet. Refunds are created when the return
					is completed.
				</p>
			) : (
				<ul className="space-y-2">
					{detail.refunds.map((refund) => (
						<li key={refund.id} className="space-y-1 border p-3 text-sm">
							<div className="flex flex-wrap items-baseline justify-between gap-2">
								<span className="font-medium">
									{REFUND_METHOD_LABELS[refund.method] ??
										refund.method.toLowerCase()}
								</span>
								<span className="tabular-nums">
									{formatReturnMoney(refund.amountMinor)}
								</span>
							</div>
							<p className="text-muted-foreground text-xs">
								{REFUND_STATUS_LABELS[refund.status] ??
									refund.status.toLowerCase()}
								{refund.provider ? ` · ${refund.provider}` : ""}
								{refund.providerReference
									? ` · ${refund.providerReference}`
									: ""}
							</p>
							{refund.paidAt ? (
								<p className="text-muted-foreground text-xs">
									Paid {formatReturnDateTime(refund.paidAt)}
								</p>
							) : null}
						</li>
					))}
				</ul>
			)}
		</section>
	);
}

export function ReturnHistorySection({ detail }: { detail: ReturnDetail }) {
	return (
		<section className="space-y-2" aria-labelledby="return-history-heading">
			<h3 id="return-history-heading" className="text-base font-semibold">
				Status history
			</h3>
			<ol className="space-y-3">
				{detail.history.map((entry) => (
					<li key={entry.id} className="border-l-2 pl-3">
						<p className="text-sm font-medium">
							{entry.fromStatus
								? RETURN_STATUS_LABELS[entry.fromStatus]
								: "Created"}{" "}
							→ {RETURN_STATUS_LABELS[entry.toStatus]}
						</p>
						<p className="text-muted-foreground text-xs">
							{formatReturnDateTime(entry.createdAt)}
						</p>
						{entry.reason ? <p className="text-sm">{entry.reason}</p> : null}
					</li>
				))}
				{detail.history.length === 0 ? (
					<li className="text-muted-foreground text-sm">
						No status changes recorded.
					</li>
				) : null}
			</ol>
		</section>
	);
}
