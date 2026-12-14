import { cn } from "@jamcas-boutique/ui/lib/utils";

/** Priority fitting fee state, mirroring the reservation API enum. */
export type PriorityFeeStatus =
	"NONE" | "PENDING" | "PAID" | "REFUNDED" | "CREDITED" | "FORFEITED";

export const PRIORITY_FEE_STATUS_LABELS: Record<PriorityFeeStatus, string> = {
	NONE: "No priority fee",
	PENDING: "Pending payment",
	PAID: "Paid",
	REFUNDED: "Refunded",
	CREDITED: "Credited",
	FORFEITED: "Forfeited",
};

const PRIORITY_FEE_STATUS_STYLES: Record<PriorityFeeStatus, string> = {
	NONE: "border-border bg-muted text-muted-foreground",
	PENDING:
		"border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300",
	PAID: "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
	REFUNDED:
		"border-blue-500/40 bg-blue-500/10 text-blue-700 dark:text-blue-300",
	CREDITED:
		"border-blue-500/40 bg-blue-500/10 text-blue-700 dark:text-blue-300",
	FORFEITED: "border-destructive/40 bg-destructive/10 text-destructive",
};

/** Small status pill for a reservation's priority fitting fee. */
export function PriorityFeeBadge({
	status,
	className,
}: {
	status: PriorityFeeStatus;
	className?: string;
}) {
	if (status === "NONE") {
		return null;
	}

	return (
		<span
			className={cn(
				"inline-flex items-center border px-2 py-1 text-[11px] font-semibold tracking-wide uppercase",
				PRIORITY_FEE_STATUS_STYLES[status],
				className,
			)}
		>
			{PRIORITY_FEE_STATUS_LABELS[status]}
		</span>
	);
}
