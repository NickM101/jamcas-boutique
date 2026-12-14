"use client";

import { Button } from "@jamcas-boutique/ui/components/button";
import { Input } from "@jamcas-boutique/ui/components/input";
import { Label } from "@jamcas-boutique/ui/components/label";
import { Skeleton } from "@jamcas-boutique/ui/components/skeleton";
import { useState } from "react";

import { StaffErrorState } from "@/app/staff/_components/staff-error-state";

import { AdminPageHeader, Pagination } from "./admin-ui";
import { formatAdminDateTime } from "./format";
import { useAuditLogs } from "./use-admin-ops";

const PAGE_SIZE = 20;

function DetailsToggle({
	entryId,
	expanded,
	onToggle,
}: {
	entryId: string;
	expanded: boolean;
	onToggle: () => void;
}) {
	return (
		<Button
			type="button"
			variant="ghost"
			aria-expanded={expanded}
			aria-controls={`audit-details-${entryId}`}
			onClick={onToggle}
		>
			{expanded ? "Hide details" : "Show details"}
		</Button>
	);
}

/** OWNER-only append-only audit trail with an entity-type filter (A-009). */
export function AuditScreen() {
	const [entityInput, setEntityInput] = useState("");
	const [entityType, setEntityType] = useState("");
	const [offset, setOffset] = useState(0);
	const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());

	const logs = useAuditLogs({
		entityType: entityType === "" ? undefined : entityType,
		limit: PAGE_SIZE,
		offset,
	});

	function handleFilter(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setEntityType(entityInput.trim());
		setOffset(0);
	}

	function handleClear() {
		setEntityInput("");
		setEntityType("");
		setOffset(0);
	}

	function toggle(entryId: string) {
		setExpanded((current) => {
			const next = new Set(current);
			if (next.has(entryId)) {
				next.delete(entryId);
			} else {
				next.add(entryId);
			}
			return next;
		});
	}

	return (
		<div className="space-y-6">
			<AdminPageHeader
				title="Audit log"
				description="Append-only record of administrative changes. Entries are written in the same transaction as the change they describe."
			/>

			<form onSubmit={handleFilter} className="flex flex-wrap items-end gap-2">
				<div className="w-full space-y-1 sm:max-w-xs">
					<Label htmlFor="audit-entity-type">Entity type</Label>
					<Input
						id="audit-entity-type"
						value={entityInput}
						onChange={(event) => setEntityInput(event.target.value)}
						placeholder="e.g. branch, user_role"
					/>
				</div>
				<Button type="submit" variant="outline" className="min-h-11">
					Filter
				</Button>
				{entityType !== "" ? (
					<Button
						type="button"
						variant="ghost"
						className="min-h-11"
						onClick={handleClear}
					>
						Clear
					</Button>
				) : null}
			</form>

			{logs.isPending ? (
				<div className="space-y-2">
					<Skeleton className="h-16 w-full" />
					<Skeleton className="h-16 w-full" />
				</div>
			) : logs.error ? (
				<StaffErrorState
					error={logs.error}
					title="Could not load the audit log"
					onRetry={() => logs.refetch()}
				/>
			) : logs.data.items.length === 0 ? (
				<p className="text-muted-foreground text-sm">No audit entries found.</p>
			) : (
				<>
					<div className="overflow-x-auto border">
						<table className="w-full min-w-[44rem] text-sm">
							<caption className="sr-only">Audit entries</caption>
							<thead className="bg-muted/50 text-left">
								<tr>
									<th scope="col" className="p-2 font-medium">
										Time
									</th>
									<th scope="col" className="p-2 font-medium">
										Actor
									</th>
									<th scope="col" className="p-2 font-medium">
										Action
									</th>
									<th scope="col" className="p-2 font-medium">
										Entity
									</th>
									<th scope="col" className="p-2 font-medium">
										Details
									</th>
								</tr>
							</thead>
							<tbody>
								{logs.data.items.map((entry) => {
									const isExpanded = expanded.has(entry.id);
									return (
										<tr key={entry.id} className="border-t align-top">
											<td className="p-2 whitespace-nowrap">
												{formatAdminDateTime(entry.createdAt)}
											</td>
											<td className="p-2">
												<span className="font-mono text-xs">
													{entry.actorUserId ?? "system"}
												</span>
											</td>
											<td className="p-2">{entry.action}</td>
											<td className="p-2">
												{entry.entityType}
												{entry.entityId ? (
													<span className="text-muted-foreground block font-mono text-xs">
														{entry.entityId}
													</span>
												) : null}
											</td>
											<td className="p-2">
												<DetailsToggle
													entryId={entry.id}
													expanded={isExpanded}
													onToggle={() => toggle(entry.id)}
												/>
												{isExpanded ? (
													<pre
														id={`audit-details-${entry.id}`}
														className="bg-muted/50 mt-2 max-h-64 overflow-auto p-2 text-xs"
													>
														{JSON.stringify(
															{
																before: entry.before ?? null,
																after: entry.after ?? null,
															},
															null,
															2,
														)}
													</pre>
												) : null}
											</td>
										</tr>
									);
								})}
							</tbody>
						</table>
					</div>

					<Pagination
						total={logs.data.total}
						limit={PAGE_SIZE}
						offset={offset}
						onOffsetChange={setOffset}
						isFetching={logs.isFetching}
					/>
				</>
			)}
		</div>
	);
}
