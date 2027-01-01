"use client";

import { Button } from "@jamcas-boutique/ui/components/button";
import {
	Empty,
	EmptyContent,
	EmptyDescription,
	EmptyHeader,
	EmptyMedia,
	EmptyTitle,
} from "@jamcas-boutique/ui/components/empty";
import { Skeleton } from "@jamcas-boutique/ui/components/skeleton";
import Link from "next/link";
import { useState } from "react";

import { EmptyIllustration } from "@/components/store/empty-illustration";

import { CustomerReturnDialog } from "./customer-return-dialog";
import { getReturnErrorMessage } from "./errors";
import {
	formatReturnDateTime,
	formatReturnMoney,
	summaryItemCount,
	summaryRefundTotal,
} from "./format";
import { ReturnStatusBadge } from "./return-status-badge";
import { useMyReturns } from "./use-returns";

/** The signed-in customer's returns with status, totals and a detail dialog. */
export function AccountReturns() {
	const returns = useMyReturns();
	const [selectedId, setSelectedId] = useState<string | null>(null);

	if (returns.isPending) {
		return (
			<div className="space-y-2" role="status" aria-busy="true">
				<span className="sr-only">Loading returns</span>
				<Skeleton className="h-32 w-full" />
				<Skeleton className="h-32 w-full" />
			</div>
		);
	}

	if (returns.isError) {
		return (
			<div
				role="alert"
				className="border-destructive/40 bg-destructive/5 space-y-3 border p-4"
			>
				<h2 className="text-lg font-semibold">Could not load your returns</h2>
				<p className="text-muted-foreground text-sm">
					{getReturnErrorMessage(returns.error)}
				</p>
				<Button
					type="button"
					variant="outline"
					className="min-h-11"
					onClick={() => returns.refetch()}
				>
					Try again
				</Button>
			</div>
		);
	}

	if (returns.data.length === 0) {
		return (
			<Empty className="border">
				<EmptyHeader>
					<EmptyMedia>
						<EmptyIllustration kind="returns" />
					</EmptyMedia>
					<EmptyTitle>No returns yet</EmptyTitle>
					<EmptyDescription>
						Open a completed purchase and choose “Return or exchange” to start a
						return.
					</EmptyDescription>
				</EmptyHeader>
				<EmptyContent>
					<Link
						href="/account/orders"
						className="border-border hover:bg-muted inline-flex min-h-11 items-center border px-4 text-sm font-medium"
					>
						View my purchases
					</Link>
				</EmptyContent>
			</Empty>
		);
	}

	return (
		<>
			<ul className="space-y-4">
				{returns.data.map((summary) => (
					<li key={summary.id}>
						<article
							aria-labelledby={`return-${summary.id}`}
							className="space-y-3 border p-4"
						>
							<div className="flex flex-wrap items-start justify-between gap-2">
								<div className="space-y-1">
									<h2
										id={`return-${summary.id}`}
										className="font-mono text-sm font-medium"
									>
										{summary.reference}
									</h2>
									<p className="text-muted-foreground text-xs">
										Sale {summary.saleReference}
									</p>
									<p className="text-muted-foreground text-xs">
										Requested {formatReturnDateTime(summary.createdAt)}
									</p>
								</div>
								<ReturnStatusBadge status={summary.status} />
							</div>

							<div className="flex flex-wrap items-center justify-between gap-2 text-sm">
								<p className="text-muted-foreground">
									{summaryItemCount(summary)}{" "}
									{summaryItemCount(summary) === 1 ? "item" : "items"}
								</p>
								<p className="font-medium tabular-nums">
									Refund {formatReturnMoney(summaryRefundTotal(summary))}
								</p>
							</div>

							<Button
								type="button"
								variant="outline"
								className="min-h-11"
								onClick={() => setSelectedId(summary.id)}
							>
								View details
							</Button>
						</article>
					</li>
				))}
			</ul>

			{selectedId ? (
				<CustomerReturnDialog
					key={selectedId}
					returnId={selectedId}
					onClose={() => setSelectedId(null)}
				/>
			) : null}
		</>
	);
}
