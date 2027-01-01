"use client";

import { Button, buttonVariants } from "@jamcas-boutique/ui/components/button";
import {
	Empty,
	EmptyContent,
	EmptyDescription,
	EmptyHeader,
	EmptyMedia,
	EmptyTitle,
} from "@jamcas-boutique/ui/components/empty";
import { Skeleton } from "@jamcas-boutique/ui/components/skeleton";
import { Coins, Gift, Minus, Percent, Plus, Sparkles } from "lucide-react";
import Link from "next/link";

import { EmptyIllustration } from "@/components/store/empty-illustration";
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
					<EmptyMedia>
						<EmptyIllustration kind="loyalty" />
					</EmptyMedia>
					<EmptyTitle>Loyalty programme unavailable</EmptyTitle>
					<EmptyDescription>
						The boutique has not published loyalty rates yet. Check back soon.
					</EmptyDescription>
				</EmptyHeader>
			</Empty>
		);
	}

	const rows = [
		{
			icon: Sparkles,
			text: (
				<>
					Earn {formatPoints(rule.earnRatePointsPerHundred)}{" "}
					{pointWord(rule.earnRatePointsPerHundred)} for every KES 100 you
					spend.
				</>
			),
		},
		{
			icon: Coins,
			text: (
				<>
					Each point is worth {formatKes(rule.redeemValueMinorPerPoint)} when
					you redeem it.
				</>
			),
		},
		{
			icon: Gift,
			text: (
				<>
					Redeem at least {formatPoints(rule.minRedeemPoints)}{" "}
					{pointWord(rule.minRedeemPoints)} in one purchase.
				</>
			),
		},
		{
			icon: Percent,
			text: <>Points can cover up to {rule.maxRedeemPercent}% of a sale.</>,
		},
	];

	return (
		<ul className="space-y-2.5 text-sm">
			{rows.map((row) => (
				<li key={row.text.key ?? row.icon.name} className="flex gap-2.5">
					<row.icon
						aria-hidden="true"
						className="text-primary mt-0.5 size-4 shrink-0"
					/>
					<span>{row.text}</span>
				</li>
			))}
		</ul>
	);
}

function LedgerEntry({ entry }: { entry: LoyaltyTransactionView }) {
	const positive = entry.pointsDelta > 0;

	return (
		<li className="bg-card flex gap-3 border p-3 text-sm">
			<span
				aria-hidden="true"
				className={
					positive
						? "grid size-9 shrink-0 place-items-center bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
						: "bg-muted text-muted-foreground grid size-9 shrink-0 place-items-center"
				}
			>
				{positive ? <Plus className="size-4" /> : <Minus className="size-4" />}
			</span>
			<div className="min-w-0 flex-1 space-y-1">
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
			</div>
		</li>
	);
}

function LoyaltySummary({ summary }: { summary: LoyaltySummaryView }) {
	const rule = summary.rule;
	const balance = summary.pointsBalance;
	const remainingToRedeem =
		rule && balance < rule.minRedeemPoints
			? rule.minRedeemPoints - balance
			: null;
	const progressPercent =
		rule && rule.minRedeemPoints > 0
			? Math.min(100, Math.round((balance / rule.minRedeemPoints) * 100))
			: null;

	return (
		<div className="space-y-6">
			<section
				aria-labelledby="loyalty-balance-heading"
				className="bg-card space-y-2 border border-l-4 border-l-amber-500 p-6"
			>
				<p
					id="loyalty-balance-heading"
					className="text-muted-foreground text-sm"
				>
					Points balance
				</p>
				<p className="text-4xl font-semibold tabular-nums">
					{formatPoints(balance)}
				</p>
				<p className="text-muted-foreground text-sm">
					{pointWord(balance)} available to redeem
					{rule
						? ` · worth ${formatKes(balance * rule.redeemValueMinorPerPoint)}`
						: ""}
				</p>
				{rule && remainingToRedeem !== null ? (
					<div className="max-w-md space-y-1.5 pt-1">
						<div
							role="progressbar"
							aria-label="Progress to the minimum redemption"
							aria-valuemin={0}
							aria-valuemax={rule.minRedeemPoints}
							aria-valuenow={Math.min(balance, rule.minRedeemPoints)}
							className="bg-muted h-2 w-full"
						>
							<div
								className="bg-primary h-full"
								style={{ width: `${progressPercent ?? 0}%` }}
							/>
						</div>
						<p className="text-muted-foreground text-xs">
							Earn {formatPoints(remainingToRedeem)} more{" "}
							{pointWord(remainingToRedeem)} to reach the{" "}
							{formatPoints(rule.minRedeemPoints)} point minimum.
						</p>
					</div>
				) : rule ? (
					<p className="text-sm text-emerald-700 dark:text-emerald-300">
						You have enough points to redeem on your next purchase.
					</p>
				) : null}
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
							<EmptyMedia>
								<EmptyIllustration kind="loyalty" />
							</EmptyMedia>
							<EmptyTitle>No points activity yet</EmptyTitle>
							<EmptyDescription>
								Points you earn or redeem will appear here.
							</EmptyDescription>
						</EmptyHeader>
						<EmptyContent>
							<Link
								href="/shop"
								className={buttonVariants({ className: "min-h-11" })}
							>
								Browse the shop
							</Link>
						</EmptyContent>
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
