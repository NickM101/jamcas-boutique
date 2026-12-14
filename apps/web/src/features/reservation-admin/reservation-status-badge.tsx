import { cn } from "@jamcas-boutique/ui/lib/utils";

import { RESERVATION_STATUS_LABELS, RESERVATION_STATUS_STYLES } from "./status";
import type { ReservationStatus } from "./types";

export function ReservationStatusBadge({
	status,
	className,
}: {
	status: ReservationStatus;
	className?: string;
}) {
	return (
		<span
			className={cn(
				"inline-flex items-center border px-2 py-1 text-[11px] font-semibold tracking-wide uppercase",
				RESERVATION_STATUS_STYLES[status],
				className,
			)}
		>
			{RESERVATION_STATUS_LABELS[status]}
		</span>
	);
}
