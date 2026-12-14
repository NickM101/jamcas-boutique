"use client";

import { Button } from "@jamcas-boutique/ui/components/button";
import {
	Empty,
	EmptyDescription,
	EmptyHeader,
	EmptyTitle,
} from "@jamcas-boutique/ui/components/empty";
import { useState } from "react";

import {
	formatMeasurementDate,
	formatMeasurementValue,
	MEASUREMENT_FIELDS,
	type MeasurementUnitValue,
} from "./format";
import type { MeasurementSnapshot } from "./types";

type MeasurementHistoryProps = {
	snapshots: MeasurementSnapshot[];
	displayUnit: MeasurementUnitValue;
	onEdit: (snapshot: MeasurementSnapshot) => void;
	onDelete: (id: string) => void;
	deletePendingId?: string | null;
	editingId?: string | null;
};

/**
 * Dated measurement snapshots, newest first. Deleting is a two-step, explicit
 * action because a snapshot cannot be recovered.
 */
export function MeasurementHistory({
	snapshots,
	displayUnit,
	onEdit,
	onDelete,
	deletePendingId = null,
	editingId = null,
}: MeasurementHistoryProps) {
	const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);

	if (snapshots.length === 0) {
		return (
			<Empty className="border">
				<EmptyHeader>
					<EmptyTitle>No measurements saved yet</EmptyTitle>
					<EmptyDescription>
						Save your first snapshot above and it will appear here as history.
					</EmptyDescription>
				</EmptyHeader>
			</Empty>
		);
	}

	return (
		<ul className="space-y-4">
			{snapshots.map((snapshot) => {
				const date = formatMeasurementDate(snapshot.recordedAt);
				const headingId = `measurement-${snapshot.id}`;
				const values = MEASUREMENT_FIELDS.flatMap((field) => {
					const formatted = formatMeasurementValue(
						snapshot[field.key],
						displayUnit,
					);
					return formatted ? [{ label: field.label, formatted }] : [];
				});
				const confirming = deleteTargetId === snapshot.id;
				const deleting = deletePendingId === snapshot.id;

				return (
					<li key={snapshot.id}>
						<article
							aria-labelledby={headingId}
							className="space-y-3 border p-4"
						>
							<div className="flex flex-wrap items-baseline justify-between gap-2">
								<h3 id={headingId} className="text-sm font-medium">
									{date}
								</h3>
								{editingId === snapshot.id ? (
									<span className="border-border border px-2 py-1 text-xs">
										Editing
									</span>
								) : null}
							</div>

							{values.length > 0 ? (
								<dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-3">
									{values.map((value) => (
										<div key={value.label}>
											<dt className="text-muted-foreground text-xs">
												{value.label}
											</dt>
											<dd className="tabular-nums">{value.formatted}</dd>
										</div>
									))}
								</dl>
							) : (
								<p className="text-muted-foreground text-sm">
									No values on this snapshot.
								</p>
							)}

							{snapshot.notes ? (
								<p className="text-muted-foreground text-sm">
									{snapshot.notes}
								</p>
							) : null}

							{confirming ? (
								<fieldset
									aria-label={`Confirm deleting measurements from ${date}`}
									className="space-y-2 border-t pt-3"
								>
									<legend className="sr-only">
										Confirm deleting measurements from {date}
									</legend>
									<p className="text-sm">
										Delete this snapshot? This cannot be undone.
									</p>
									<div className="flex flex-col gap-2 sm:flex-row">
										<Button
											variant="destructive"
											className="min-h-11"
											disabled={deleting}
											onClick={() => onDelete(snapshot.id)}
										>
											{deleting ? "Deleting…" : "Confirm delete"}
										</Button>
										<Button
											variant="outline"
											className="min-h-11"
											disabled={deleting}
											onClick={() => setDeleteTargetId(null)}
										>
											Keep snapshot
										</Button>
									</div>
								</fieldset>
							) : (
								<div className="flex flex-wrap gap-2">
									<Button
										variant="outline"
										className="min-h-11"
										aria-label={`Edit measurements from ${date}`}
										disabled={deleting}
										onClick={() => onEdit(snapshot)}
									>
										Edit
									</Button>
									<Button
										variant="ghost"
										className="min-h-11"
										aria-label={`Delete measurements from ${date}`}
										disabled={deleting}
										onClick={() => setDeleteTargetId(snapshot.id)}
									>
										Delete
									</Button>
								</div>
							)}
						</article>
					</li>
				);
			})}
		</ul>
	);
}
