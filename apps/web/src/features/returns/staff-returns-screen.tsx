"use client";

import { Button } from "@jamcas-boutique/ui/components/button";
import {
	Empty,
	EmptyDescription,
	EmptyHeader,
	EmptyTitle,
} from "@jamcas-boutique/ui/components/empty";
import { Label } from "@jamcas-boutique/ui/components/label";
import { Skeleton } from "@jamcas-boutique/ui/components/skeleton";
import { useState } from "react";

import { StaffErrorState } from "@/app/staff/_components/staff-error-state";
import { isForbidden } from "@/app/staff/_lib/errors";

import { formatReturnDateTime, formatReturnMoney } from "./format";
import { ReturnStatusBadge } from "./return-status-badge";
import { StaffReturnDialog } from "./staff-return-dialog";
import { RETURN_STATUS_LABELS, RETURN_STATUSES } from "./status";
import type { ReturnStatus } from "./types";
import { useReturnBranches, useStaffReturns } from "./use-returns";

const SELECT_CLASS =
	"border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 h-11 w-full border px-3 text-sm outline-none focus-visible:ring-1";

const PAGE_SIZE = 20;

export function StaffReturnsScreen() {
	const branches = useReturnBranches();
	const [branchId, setBranchId] = useState<string | null>(null);
	const [status, setStatus] = useState<ReturnStatus | "ALL">("ALL");
	const [offset, setOffset] = useState(0);
	const [selectedId, setSelectedId] = useState<string | null>(null);

	const returns = useStaffReturns({
		branchId,
		status,
		// One extra row tells us whether another page exists.
		limit: PAGE_SIZE + 1,
		offset,
	});

	const rows = (returns.data ?? []).slice(0, PAGE_SIZE);
	const hasMore = (returns.data?.length ?? 0) > PAGE_SIZE;
	const page = Math.floor(offset / PAGE_SIZE) + 1;

	function handleBranchChange(value: string) {
		setBranchId(value === "ALL" ? null : value);
		setOffset(0);
	}

	function handleStatusChange(value: ReturnStatus | "ALL") {
		setStatus(value);
		setOffset(0);
	}

	return (
		<div className="space-y-6">
			<div>
				<h1 className="text-2xl font-semibold">Returns</h1>
				<p className="text-muted-foreground text-sm">
					Customer returns and exchanges. Approve or reject requests, receive
					the garments, and complete the refund to the original tender.
				</p>
			</div>

			<section
				className="grid grid-cols-1 gap-4 sm:grid-cols-2"
				aria-label="Return filters"
			>
				<div className="space-y-2">
					<Label htmlFor="return-branch-filter" className="text-sm">
						Branch
					</Label>
					<select
						id="return-branch-filter"
						value={branchId ?? "ALL"}
						onChange={(event) => handleBranchChange(event.target.value)}
						className={SELECT_CLASS}
					>
						<option value="ALL">All branches</option>
						{(branches.data ?? []).map((branch) => (
							<option key={branch.id} value={branch.id}>
								{branch.name}
							</option>
						))}
					</select>
				</div>

				<div className="space-y-2">
					<Label htmlFor="return-status-filter" className="text-sm">
						Status
					</Label>
					<select
						id="return-status-filter"
						value={status}
						onChange={(event) =>
							handleStatusChange(event.target.value as ReturnStatus | "ALL")
						}
						className={SELECT_CLASS}
					>
						<option value="ALL">All statuses</option>
						{RETURN_STATUSES.map((value) => (
							<option key={value} value={value}>
								{RETURN_STATUS_LABELS[value]}
							</option>
						))}
					</select>
				</div>
			</section>

			{branches.error ? (
				<StaffErrorState
					error={branches.error}
					title="Could not load branches"
					onRetry={() => branches.refetch()}
				/>
			) : null}

			{returns.isPending ? (
				<div className="space-y-2" role="status" aria-busy="true">
					<span className="sr-only">Loading returns</span>
					<Skeleton className="h-28 w-full" />
					<Skeleton className="h-28 w-full" />
				</div>
			) : returns.error ? (
				<StaffErrorState
					error={returns.error}
					title={
						isForbidden(returns.error) ? undefined : "Could not load returns"
					}
					onRetry={
						isForbidden(returns.error) ? undefined : () => returns.refetch()
					}
				/>
			) : rows.length === 0 ? (
				<Empty className="border">
					<EmptyHeader>
						<EmptyTitle>No returns found</EmptyTitle>
						<EmptyDescription>
							No returns match this branch and status.
						</EmptyDescription>
					</EmptyHeader>
				</Empty>
			) : (
				<>
					<ul className="space-y-3">
						{rows.map((summary) => (
							<li key={summary.id}>
								<article
									aria-labelledby={`staff-return-${summary.id}`}
									className="space-y-3 border p-4"
								>
									<div className="flex flex-wrap items-start justify-between gap-2">
										<div className="space-y-1">
											<h2
												id={`staff-return-${summary.id}`}
												className="font-mono text-sm font-medium"
											>
												{summary.reference}
											</h2>
											<p className="text-muted-foreground text-xs">
												Sale {summary.saleReference} · {summary.branchName}
											</p>
											<p className="text-muted-foreground text-xs">
												{summary.customerFullName ?? "Walk-in customer"} ·
												Requested {formatReturnDateTime(summary.createdAt)}
											</p>
										</div>
										<ReturnStatusBadge status={summary.status} />
									</div>

									<div className="flex flex-wrap items-center justify-between gap-2 text-sm">
										<p className="text-muted-foreground">
											{summary.itemQuantity}{" "}
											{summary.itemQuantity === 1 ? "item" : "items"}
										</p>
										<p className="font-medium tabular-nums">
											Refund {formatReturnMoney(summary.refundTotalMinor)}
										</p>
									</div>

									<Button
										type="button"
										variant="outline"
										className="min-h-11"
										onClick={() => setSelectedId(summary.id)}
									>
										Open return
									</Button>
								</article>
							</li>
						))}
					</ul>

					<nav
						aria-label="Pagination"
						className="flex flex-wrap items-center justify-between gap-2 text-sm"
					>
						<p className="text-muted-foreground">Page {page}</p>
						<div className="flex gap-2">
							<Button
								type="button"
								variant="outline"
								className="min-h-11"
								disabled={offset === 0 || returns.isFetching}
								onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
							>
								Previous
							</Button>
							<Button
								type="button"
								variant="outline"
								className="min-h-11"
								disabled={!hasMore || returns.isFetching}
								onClick={() => setOffset(offset + PAGE_SIZE)}
							>
								Next
							</Button>
						</div>
					</nav>
				</>
			)}

			{selectedId ? (
				<StaffReturnDialog
					key={selectedId}
					returnId={selectedId}
					onClose={() => setSelectedId(null)}
				/>
			) : null}
		</div>
	);
}
