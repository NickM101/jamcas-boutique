import { Button } from "@jamcas-boutique/ui/components/button";
import {
	Empty,
	EmptyDescription,
	EmptyHeader,
	EmptyTitle,
} from "@jamcas-boutique/ui/components/empty";
import { cn } from "@jamcas-boutique/ui/lib/utils";

import { formatDateTime, formatVariant } from "@/app/staff/_lib/format";

import { isLowStock } from "./format";
import type { InventoryRow } from "./types";

type InventoryTableProps = {
	rows: InventoryRow[];
	branchName?: string;
	onAdjust: (row: InventoryRow) => void;
	onReceive: (row: InventoryRow) => void;
};

function QuantityCell({ value, low }: { value: number; low?: boolean }) {
	return (
		<span className="inline-flex items-center justify-end gap-2 tabular-nums">
			{value}
			{low ? (
				<span className="border-destructive/40 text-destructive border px-1.5 py-0.5 text-[10px] font-semibold uppercase">
					Low
				</span>
			) : null}
		</span>
	);
}

export function InventoryTable({
	rows,
	branchName,
	onAdjust,
	onReceive,
}: InventoryTableProps) {
	if (rows.length === 0) {
		return (
			<Empty className="border">
				<EmptyHeader>
					<EmptyTitle>No inventory rows</EmptyTitle>
					<EmptyDescription>
						This branch has no stock recorded yet. Receive stock to start
						tracking it.
					</EmptyDescription>
				</EmptyHeader>
			</Empty>
		);
	}

	return (
		<div className="space-y-2">
			<div className="overflow-x-auto border">
				<table className="w-full min-w-[52rem] border-collapse text-left text-sm">
					<caption className="sr-only">
						Inventory by variant{branchName ? ` at ${branchName}` : ""}
					</caption>
					<thead className="bg-muted/60">
						<tr>
							<th scope="col" className="px-3 py-3 font-medium">
								SKU
							</th>
							<th scope="col" className="px-3 py-3 font-medium">
								Product
							</th>
							<th scope="col" className="px-3 py-3 font-medium">
								Size / colour
							</th>
							<th scope="col" className="px-3 py-3 text-right font-medium">
								On hand
							</th>
							<th scope="col" className="px-3 py-3 text-right font-medium">
								Reserved
							</th>
							<th scope="col" className="px-3 py-3 text-right font-medium">
								Available
							</th>
							<th scope="col" className="px-3 py-3 text-right font-medium">
								Reorder
							</th>
							<th scope="col" className="px-3 py-3 font-medium">
								Updated
							</th>
							<th scope="col" className="px-3 py-3">
								<span className="sr-only">Actions</span>
							</th>
						</tr>
					</thead>
					<tbody>
						{rows.map((row) => {
							const low = isLowStock(row);
							return (
								<tr key={row.inventoryId} className="border-t">
									<th
										scope="row"
										className="px-3 py-3 font-medium whitespace-nowrap"
									>
										{row.sku}
									</th>
									<td className="px-3 py-3">
										<span className="block">{row.productName}</span>
										<span className="text-muted-foreground block text-xs">
											{row.styleNumber}
										</span>
									</td>
									<td className="px-3 py-3 whitespace-nowrap">
										{formatVariant(row.size, row.colour)}
									</td>
									<td
										data-testid="inventory-on-hand"
										className="px-3 py-3 text-right tabular-nums"
									>
										{row.quantityOnHand}
									</td>
									<td
										data-testid="inventory-reserved"
										className="px-3 py-3 text-right tabular-nums"
									>
										{row.quantityReserved}
									</td>
									<td
										data-testid="inventory-available"
										className={cn(
											"px-3 py-3 text-right",
											low && "text-destructive",
										)}
									>
										<QuantityCell value={row.available} low={low} />
									</td>
									<td className="px-3 py-3 text-right tabular-nums">
										{row.reorderLevel}
									</td>
									<td className="text-muted-foreground px-3 py-3 text-xs whitespace-nowrap">
										{formatDateTime(row.updatedAt)}
									</td>
									<td className="px-3 py-3">
										<div className="flex justify-end gap-2">
											<Button
												type="button"
												size="sm"
												variant="outline"
												className="min-h-11"
												onClick={() => onAdjust(row)}
												aria-label={`Adjust stock for ${row.sku}`}
											>
												Adjust
											</Button>
											<Button
												type="button"
												size="sm"
												variant="outline"
												className="min-h-11"
												onClick={() => onReceive(row)}
												aria-label={`Receive stock for ${row.sku}`}
											>
												Receive
											</Button>
										</div>
									</td>
								</tr>
							);
						})}
					</tbody>
				</table>
			</div>
			<p className="text-muted-foreground text-xs sm:hidden">
				Swipe the table sideways to see every column.
			</p>
		</div>
	);
}
