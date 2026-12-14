"use client";

import { Button } from "@jamcas-boutique/ui/components/button";
import { useState } from "react";
import { RequestReturnDialog } from "./request-return-dialog";
import { isReturnEligible } from "./status";
import type { SaleForReturn } from "./types";

/**
 * "Return or exchange" action for one completed sale. Hidden when the sale is
 * not completed or clearly outside the 14-day window; the API still enforces
 * both when the request is submitted.
 */
export function ReturnRequestAction({
	sale,
	className,
}: {
	sale: SaleForReturn;
	className?: string;
}) {
	const [open, setOpen] = useState(false);

	if (!isReturnEligible(sale)) {
		return null;
	}

	return (
		<>
			<Button
				type="button"
				variant="outline"
				className={className ?? "min-h-11"}
				onClick={() => setOpen(true)}
			>
				Return or exchange
			</Button>
			{open ? (
				<RequestReturnDialog sale={sale} onClose={() => setOpen(false)} />
			) : null}
		</>
	);
}
