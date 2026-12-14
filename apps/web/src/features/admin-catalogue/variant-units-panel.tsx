"use client";

import { Button } from "@jamcas-boutique/ui/components/button";
import { Skeleton } from "@jamcas-boutique/ui/components/skeleton";
import { useState } from "react";

import { formatDateTime, formatVariant } from "@/app/staff/_lib/format";
import { DamageUnitDialog } from "@/features/units/damage-unit-dialog";
import { ReceiveUnitsDialog } from "@/features/units/receive-units-dialog";
import type {
	BranchOption,
	GarmentUnitView,
	ReceiveUnitsValues,
} from "@/features/units/types";
import { UnitStatusBadge } from "@/features/units/unit-status-badge";

import type { AdminVariant } from "./types";
import {
	useDamageUnit,
	useReceiveUnits,
	useVariantUnits,
} from "./use-admin-catalogue";

type VariantUnitsPanelProps = {
	variant: AdminVariant;
	branches: BranchOption[];
	/** OWNER/MANAGER only; the API also authorizes the branch. */
	canDamage: boolean;
};

/**
 * Physical units behind a SERIALIZED variant: their serials, manufacturer
 * codes, branch and status, plus receipt and damage write-off.
 */
export function VariantUnitsPanel({
	variant,
	branches,
	canDamage,
}: VariantUnitsPanelProps) {
	const units = useVariantUnits(variant.id);
	const receive = useReceiveUnits();
	const damage = useDamageUnit();

	const [receiveOpen, setReceiveOpen] = useState(false);
	const [damageTarget, setDamageTarget] = useState<GarmentUnitView | null>(
		null,
	);
	const [notice, setNotice] = useState<string | null>(null);

	const branchNames = new Map(
		branches.map((branch) => [branch.id, branch.name]),
	);

	function openReceive() {
		receive.reset();
		setNotice(null);
		setReceiveOpen(true);
	}

	function submitReceive(values: ReceiveUnitsValues) {
		receive.mutate(
			{ variantId: variant.id, ...values },
			{
				onSuccess: (result) => {
					setReceiveOpen(false);
					setNotice(
						`${result.units?.length ?? values.quantity} unit(s) received.`,
					);
				},
			},
		);
	}

	function openDamage(unit: GarmentUnitView) {
		damage.reset();
		setNotice(null);
		setDamageTarget(unit);
	}

	function submitDamage(reason: string) {
		if (!damageTarget) {
			return;
		}
		const serial = damageTarget.serial;
		damage.mutate(
			{ unitId: damageTarget.id, reason },
			{
				onSuccess: () => {
					setDamageTarget(null);
					setNotice(`${serial} marked damaged.`);
				},
			},
		);
	}

	return (
		<section
			aria-label={`Units for ${variant.sku}`}
			className="mt-3 space-y-3 border-t pt-3"
		>
			<div className="flex flex-wrap items-center justify-between gap-2">
				<div>
					<h3 className="text-sm font-semibold">Serialized units</h3>
					<p className="text-muted-foreground text-xs">
						{variant.sku} · {formatVariant(variant.size, variant.colour)}
					</p>
				</div>
				<Button
					type="button"
					variant="outline"
					className="min-h-11"
					onClick={openReceive}
				>
					Receive units
				</Button>
			</div>

			{notice ? (
				<p role="status" className="bg-muted/50 border p-2 text-sm">
					{notice}
				</p>
			) : null}

			{units.isPending ? (
				<div className="space-y-2" role="status" aria-busy="true">
					<span className="sr-only">Loading units</span>
					<Skeleton className="h-11 w-full" />
					<Skeleton className="h-11 w-full" />
				</div>
			) : units.error ? (
				<div className="space-y-2 border p-3 text-sm">
					<p className="text-destructive">
						Could not load units.{" "}
						{units.error instanceof Error ? units.error.message : ""}
					</p>
					<Button
						type="button"
						variant="outline"
						className="min-h-11"
						onClick={() => units.refetch()}
					>
						Try again
					</Button>
				</div>
			) : units.data.items.length === 0 ? (
				<p className="text-muted-foreground border p-3 text-sm">
					No units received yet. Receive the first physical garment to start
					tracking serials.
				</p>
			) : (
				<div className="overflow-x-auto border">
					<table className="w-full min-w-[44rem] border-collapse text-left text-sm">
						<caption className="sr-only">Units for {variant.sku}</caption>
						<thead className="bg-muted/60">
							<tr>
								<th scope="col" className="px-2 py-2 font-medium">
									Serial
								</th>
								<th scope="col" className="px-2 py-2 font-medium">
									Manufacturer code
								</th>
								<th scope="col" className="px-2 py-2 font-medium">
									Branch
								</th>
								<th scope="col" className="px-2 py-2 font-medium">
									Status
								</th>
								<th scope="col" className="px-2 py-2 font-medium">
									Received
								</th>
								{canDamage ? (
									<th scope="col" className="px-2 py-2">
										<span className="sr-only">Actions</span>
									</th>
								) : null}
							</tr>
						</thead>
						<tbody>
							{units.data.items.map((unit) => (
								<tr key={unit.id} className="border-t">
									<th
										scope="row"
										className="px-2 py-2 font-mono text-xs font-medium whitespace-nowrap"
									>
										{unit.serial}
									</th>
									<td className="text-muted-foreground px-2 py-2 font-mono text-xs">
										{unit.manufacturerCode ?? "—"}
									</td>
									<td className="px-2 py-2">
										{branchNames.get(unit.branchId) ?? "Unknown branch"}
									</td>
									<td className="px-2 py-2">
										<UnitStatusBadge status={unit.status} />
									</td>
									<td className="text-muted-foreground px-2 py-2 text-xs whitespace-nowrap">
										{formatDateTime(unit.receivedAt)}
									</td>
									{canDamage ? (
										<td className="px-2 py-2 text-right">
											<Button
												type="button"
												size="sm"
												variant="outline"
												className="min-h-11"
												disabled={unit.status !== "IN_STOCK"}
												onClick={() => openDamage(unit)}
												aria-label={`Mark ${unit.serial} damaged`}
											>
												Mark damaged
											</Button>
										</td>
									) : null}
								</tr>
							))}
						</tbody>
					</table>
				</div>
			)}

			<ReceiveUnitsDialog
				key={`receive-${variant.id}`}
				open={receiveOpen}
				variant={{ id: variant.id, sku: variant.sku }}
				branches={branches}
				onClose={() => setReceiveOpen(false)}
				onSubmit={submitReceive}
				isPending={receive.isPending}
				error={receive.error}
			/>

			<DamageUnitDialog
				key={`damage-${damageTarget?.id ?? "closed"}`}
				open={damageTarget !== null}
				unit={
					damageTarget
						? { serial: damageTarget.serial, sku: damageTarget.sku }
						: null
				}
				onClose={() => setDamageTarget(null)}
				onSubmit={submitDamage}
				isPending={damage.isPending}
				error={damage.error}
			/>
		</section>
	);
}
