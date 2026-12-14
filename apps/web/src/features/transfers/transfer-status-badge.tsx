import { cn } from "@jamcas-boutique/ui/lib/utils";

import { TRANSFER_STATUS_LABELS, TRANSFER_STATUS_STYLES } from "./status";
import type { TransferStatus } from "./types";

export function TransferStatusBadge({
	status,
	className,
}: {
	status: TransferStatus;
	className?: string;
}) {
	return (
		<span
			className={cn(
				"inline-flex items-center border px-2 py-1 text-[11px] font-semibold tracking-wide uppercase",
				TRANSFER_STATUS_STYLES[status],
				className,
			)}
		>
			{TRANSFER_STATUS_LABELS[status]}
		</span>
	);
}
