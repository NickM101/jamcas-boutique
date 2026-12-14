import { cn } from "@jamcas-boutique/ui/lib/utils";

import { RETURN_STATUS_LABELS, RETURN_STATUS_STYLES } from "./status";
import type { ReturnStatus } from "./types";

export function ReturnStatusBadge({
	status,
	className,
}: {
	status: ReturnStatus;
	className?: string;
}) {
	return (
		<span
			className={cn(
				"inline-flex items-center border px-2 py-1 text-[11px] font-semibold tracking-wide uppercase",
				RETURN_STATUS_STYLES[status],
				className,
			)}
		>
			{RETURN_STATUS_LABELS[status]}
		</span>
	);
}
