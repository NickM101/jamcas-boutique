import { cn } from "@jamcas-boutique/ui/lib/utils";

import { SALE_STATUS_LABELS, SALE_STATUS_STYLES } from "./status";
import type { SaleStatus } from "./types";

export function SaleStatusBadge({
	status,
	className,
}: {
	status: SaleStatus;
	className?: string;
}) {
	return (
		<span
			className={cn(
				"inline-flex items-center border px-2 py-1 text-[11px] font-semibold tracking-wide uppercase",
				SALE_STATUS_STYLES[status],
				className,
			)}
		>
			{SALE_STATUS_LABELS[status]}
		</span>
	);
}
