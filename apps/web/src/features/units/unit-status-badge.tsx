import type { UnitStatus } from "./types";

export const UNIT_STATUS_LABELS: Record<UnitStatus, string> = {
	IN_STOCK: "In stock",
	RESERVED: "Reserved",
	SOLD: "Sold",
	IN_TRANSFER: "In transfer",
	DAMAGED: "Damaged",
};

const STATUS_CLASSES: Record<UnitStatus, string> = {
	IN_STOCK: "border-emerald-500/40 bg-emerald-500/10 text-emerald-700",
	RESERVED: "border-amber-500/40 bg-amber-500/10 text-amber-700",
	SOLD: "border-border bg-muted/50 text-muted-foreground",
	IN_TRANSFER: "border-sky-500/40 bg-sky-500/10 text-sky-700",
	DAMAGED: "border-destructive/40 bg-destructive/5 text-destructive",
};

/** Compact status pill shared by the unit lists and dialogs. */
export function UnitStatusBadge({ status }: { status: UnitStatus }) {
	return (
		<span
			className={`inline-flex items-center border px-1.5 py-0.5 text-[10px] font-semibold uppercase ${STATUS_CLASSES[status]}`}
		>
			{UNIT_STATUS_LABELS[status]}
		</span>
	);
}
