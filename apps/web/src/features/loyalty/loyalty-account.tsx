"use client";

import { Button } from "@jamcas-boutique/ui/components/button";
import {
	Empty,
	EmptyDescription,
	EmptyHeader,
	EmptyTitle,
} from "@jamcas-boutique/ui/components/empty";
import { Skeleton } from "@jamcas-boutique/ui/components/skeleton";

import { formatKes } from "@/lib/money";

import { getLoyaltyErrorMessage } from "./errors";
import {
	formatLoyaltyDate,
	formatPoints,
	formatPointsDelta,
	LOYALTY_TRANSACTION_LABELS,
} from "./format";
import type {
	LoyaltyRuleView,
	LoyaltySummaryView,
	LoyaltyTransactionView,
} from "./types";
import { useLoyaltySummary } from "./use-loyalty";

function pointWord(points: number): string {
	return points === 1 ? "point" : "points";
}

function HowItWorks({ rule }: { rule: LoyaltyRuleView | null }) {
	if (!rule) {
		return (
			<Empty className="border">
				<EmptyHeader>
					<EmptyTitle>Loyalty programme unavailable</EmptyTitle>
					<EmptyDescription>
						The boutique has not published loyalty rates yet. Check back soon.
					</EmptyDescription>
				</EmptyHeader>
			</Empty>
		);
	}

	return (
		<ul className="space-y-2 text-sm">
			<li>
				Earn {formatPoints(rule.earnRatePointsPerHundred)}{" "}
				{pointWord(rule.earnRatePointsPerHundred)} for every KES 100 you spend.
			</li>
			<li>
				Each point is worth {formatKes(rule.redeemValueMinorPerPoint)} when you
				redeem it.
			</li>
			<li>
				Redeem at least {formatPoints(rule.minRedeemPoints)}{" "}
				{pointWord(rule.minRedeemPoints)} in one purchase.
			</li>
			<li>Points can cover up to {rule.maxRedeemPercent}% of a sale.</li>
		</ul>
	);
}

function LedgerEntry({ entry }: { entry: LoyaltyTransactionView }) {
	const positive = entry.pointsDelta > 0;

	return (
		<li className="space-y-1 border p-3 text-sm">
			<div className="flex flex-wrap items-baseline justify-between gap-2">
				<span className="font-medium">
					{LOYALTY_TRANSACTION_LABELS[entry.type]}
				</span>
				<span
					className={
						positive
							? "text-emerald-700 tabular-nums dark:text-emerald-300"
							: "tabular-nums"
					}
				>
					{formatPointsDelta(entry.pointsDelta)} points
				</span>
			</div>
			{entry.reason ? (
				<p className="text-muted-foreground text-xs">{entry.reason}</p>
			) : null}
			<p className="text-muted-foreground text-xs">
				{formatLoyaltyDate(entry.createdAt)} · Balance after{" "}
				{formatPoints(entry.balanceAfter)} points
			</p>
		</li>
	);
}

function LoyaltySummary({ summary }: { summary: LoyaltySummaryView }) {
	return (
		<div className="space-y-6">
			<section
				aria-labelledby="loyalty-balance-heading"
				className="bg-muted/30 space-y-1 border p-6"
			>
				<p
					id="loyalty-balance-heading"
					className="text-muted-foreground text-sm"
				>
					Points balance
				</p>
				<p className="text-4xl font-semibold tabular-nums">
					{formatPoints(summary.pointsBalance)}
				</p>
				<p className="text-muted-foreground text-sm">
					{pointWord(summary.pointsBalance)} available to redeem
				</p>
			</section>

			<section aria-labelledby="loyalty-how-heading" className="space-y-3">
				<h2 id="loyalty-how-heading" className="text-lg font-semibold">
					How it works
				</h2>
				<HowItWorks rule={summary.rule} />
			</section>

			<section aria-labelledby="loyalty-history-heading" className="space-y-3">
				<h2 id="loyalty-history-heading" className="text-lg font-semibold">
					Points history
				</h2>
				{summary.transactions.length === 0 ? (
					<Empty className="border">
						<EmptyHeader>
							<EmptyTitle>No points activity yet</EmptyTitle>
							<EmptyDescription>
								Points you earn or redeem will appear here.
							</EmptyDescription>
						</EmptyHeader>
					</Empty>
				) : (
					<ul className="space-y-2">
						{summary.transactions.map((entry) => (
							<LedgerEntry key={entry.id} entry={entry} />
						))}
					</ul>
				)}
			</section>
		</div>
	);
}

/** Signed-in customer's loyalty balance, programme rates and ledger. */
export function LoyaltyAccount() {
	const summary = useLoyaltySummary();

	if (summary.isPending) {
		return (
			<div className="space-y-2" role="status" aria-busy="true">
				<span className="sr-only">Loading loyalty points</span>
				<Skeleton className="h-32 w-full" />
				<Skeleton className="h-40 w-full" />
			</div>
		);
	}

	if (summary.isError) {
		return (
			<div
				role="alert"
				className="border-destructive/40 bg-destructive/5 space-y-3 border p-4"
			>
				<h2 className="text-lg font-semibold">Could not load your loyalty</h2>
				<p className="text-muted-foreground text-sm">
					{getLoyaltyErrorMessage(summary.error)}
				</p>
				<Button
					variant="outline"
					className="min-h-11"
					onClick={() => summary.refetch()}
				>
					Try again
				</Button>
			</div>
		);
	}

	return <LoyaltySummary summary={summary.data} />;
}
