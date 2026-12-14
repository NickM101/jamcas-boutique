import { Button } from "@jamcas-boutique/ui/components/button";
import {
	Empty,
	EmptyDescription,
	EmptyHeader,
	EmptyTitle,
} from "@jamcas-boutique/ui/components/empty";

import { formatDateTime, formatVariant } from "@/app/staff/_lib/format";

import type { GarmentUnitView } from "./types";
import { UnitStatusBadge } from "./unit-status-badge";

type UnitTableProps = {
	units: GarmentUnitView[];
	branchNames: ReadonlyMap<string, string>;
	/** OWNER/MANAGER only; INVENTORY sees a read-only list. */
	canDamage: boolean;
	onDamage: (unit: GarmentUnitView) => void;
};

/** Read-only serialized unit list with an optional write-off action. */
export function UnitTable({
	units,
	branchNames,
	canDamage,
	onDamage,
}: UnitTableProps) {
	if (units.length === 0) {
		return (
			<Empty className="border">
				<EmptyHeader>
					<EmptyTitle>No units found</EmptyTitle>
					<EmptyDescription>
						No serialized garments match this branch, status and search.
					</EmptyDescription>
				</EmptyHeader>
			</Empty>
		);
	}

	return (
		<div className="overflow-x-auto border">
			<table className="w-full min-w-[56rem] border-collapse text-left text-sm">
				<caption className="sr-only">
					Serialized garment units with branch and status
				</caption>
				<thead className="bg-muted/60">
					<tr>
						<th scope="col" className="px-3 py-3 font-medium">
							Serial
						</th>
						<th scope="col" className="px-3 py-3 font-medium">
							Product / SKU
						</th>
						<th scope="col" className="px-3 py-3 font-medium">
							Manufacturer code
						</th>
						<th scope="col" className="px-3 py-3 font-medium">
							Branch
						</th>
						<th scope="col" className="px-3 py-3 font-medium">
							Status
						</th>
						<th scope="col" className="px-3 py-3 font-medium">
							Received
						</th>
						{canDamage ? (
							<th scope="col" className="px-3 py-3">
								<span className="sr-only">Actions</span>
							</th>
						) : null}
					</tr>
				</thead>
				<tbody>
					{units.map((unit) => (
						<tr key={unit.id} className="border-t">
							<th
								scope="row"
								className="px-3 py-3 font-mono text-xs font-medium whitespace-nowrap"
							>
								{unit.serial}
							</th>
							<td className="px-3 py-3">
								<span className="block">{unit.product.name}</span>
								<span className="text-muted-foreground block text-xs">
									{unit.sku} · {formatVariant(unit.size, unit.colour)}
								</span>
							</td>
							<td className="text-muted-foreground px-3 py-3 font-mono text-xs">
								{unit.manufacturerCode ?? "—"}
							</td>
							<td className="px-3 py-3">
								{branchNames.get(unit.branchId) ?? "Unknown branch"}
							</td>
							<td className="px-3 py-3">
								<UnitStatusBadge status={unit.status} />
							</td>
							<td className="text-muted-foreground px-3 py-3 text-xs whitespace-nowrap">
								{formatDateTime(unit.receivedAt)}
							</td>
							{canDamage ? (
								<td className="px-3 py-3">
									<div className="flex justify-end">
										<Button
											type="button"
											size="sm"
											variant="outline"
											className="min-h-11"
											disabled={unit.status !== "IN_STOCK"}
											onClick={() => onDamage(unit)}
											aria-label={`Mark ${unit.serial} damaged`}
										>
											Mark damaged
										</Button>
									</div>
								</td>
							) : null}
						</tr>
					))}
				</tbody>
			</table>
		</div>
	);
}
