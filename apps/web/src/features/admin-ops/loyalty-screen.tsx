"use client";

import { Button } from "@jamcas-boutique/ui/components/button";
import { Input } from "@jamcas-boutique/ui/components/input";
import { Label } from "@jamcas-boutique/ui/components/label";
import { Skeleton } from "@jamcas-boutique/ui/components/skeleton";
import { useState } from "react";

import { Dialog } from "@/app/staff/_components/dialog";
import { StaffErrorState } from "@/app/staff/_components/staff-error-state";
import { getErrorMessage } from "@/app/staff/_lib/errors";
import { formatKes, parseKesToMinor } from "@/lib/money";

import { hasRole } from "./access";
import { AdminPageHeader, FieldError } from "./admin-ui";
import { formatAdminDate, formatAdminDateTime, toDateInput } from "./format";
import type { LoyaltyRuleView } from "./types";
import {
	useAdminAccount,
	useCreateLoyaltyRule,
	useLoyaltyRules,
} from "./use-admin-ops";

type RuleDraft = {
	earnRate: string;
	redeemValue: string;
	minPoints: string;
	maxPercent: string;
	effectiveFrom: string;
	effectiveTo: string;
};

type RuleErrors = Partial<Record<keyof RuleDraft, string>>;

function wholeNumber(
	value: string,
	minimum: number,
	maximum: number,
	label: string,
): { value: number } | { error: string } {
	const parsed = Number(value.trim());
	if (value.trim() === "" || !Number.isInteger(parsed)) {
		return { error: `${label} must be a whole number.` };
	}
	if (parsed < minimum || parsed > maximum) {
		return { error: `${label} must be between ${minimum} and ${maximum}.` };
	}
	return { value: parsed };
}

function parseDate(value: string): Date | null {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
		return null;
	}
	const date = new Date(`${value}T00:00:00`);
	return Number.isNaN(date.getTime()) ? null : date;
}

function validateRule(draft: RuleDraft): {
	errors: RuleErrors;
	payload: {
		earnRatePointsPerHundred: number;
		redeemValueMinorPerPoint: number;
		minRedeemPoints: number;
		maxRedeemPercent: number;
		effectiveFrom: Date;
		effectiveTo?: Date;
	} | null;
} {
	const errors: RuleErrors = {};

	const earn = wholeNumber(draft.earnRate, 1, 1000, "Earn rate");
	const redeem = parseKesToMinor(draft.redeemValue);
	const minimum = wholeNumber(draft.minPoints, 0, 1_000_000, "Minimum points");
	const percent = wholeNumber(draft.maxPercent, 0, 100, "Maximum percent");
	const from = parseDate(draft.effectiveFrom);
	const to = draft.effectiveTo === "" ? null : parseDate(draft.effectiveTo);

	if ("error" in earn) errors.earnRate = earn.error;
	if (redeem === null || redeem <= 0 || redeem > 1_000_000) {
		errors.redeemValue = "Enter a KES value between 0.01 and 10,000.";
	}
	if ("error" in minimum) errors.minPoints = minimum.error;
	if ("error" in percent) errors.maxPercent = percent.error;
	if (!from) {
		errors.effectiveFrom = "Choose the date the rule starts.";
	}
	if (draft.effectiveTo !== "" && !to) {
		errors.effectiveTo = "Choose a valid end date or leave it empty.";
	} else if (from && to && to <= from) {
		errors.effectiveTo = "The end date must be after the start date.";
	}

	if (
		Object.keys(errors).length > 0 ||
		"error" in earn ||
		"error" in minimum ||
		"error" in percent ||
		redeem === null ||
		!from
	) {
		return { errors, payload: null };
	}

	return {
		errors,
		payload: {
			earnRatePointsPerHundred: earn.value,
			redeemValueMinorPerPoint: redeem,
			minRedeemPoints: minimum.value,
			maxRedeemPercent: percent.value,
			effectiveFrom: from,
			effectiveTo: to ?? undefined,
		},
	};
}

function isCurrent(rule: LoyaltyRuleView, now: Date): boolean {
	const from = new Date(rule.effectiveFrom);
	const to = rule.effectiveTo ? new Date(rule.effectiveTo) : null;
	return from <= now && (!to || to > now);
}

function NewRuleDialog({ onClose }: { onClose: () => void }) {
	const createRule = useCreateLoyaltyRule();
	const [draft, setDraft] = useState<RuleDraft>({
		earnRate: "1",
		redeemValue: "1",
		minPoints: "100",
		maxPercent: "50",
		effectiveFrom: toDateInput(new Date()),
		effectiveTo: "",
	});

	const { errors, payload } = validateRule(draft);

	function update<K extends keyof RuleDraft>(key: K, value: RuleDraft[K]) {
		setDraft((current) => ({ ...current, [key]: value }));
	}

	function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (!payload || createRule.isPending) {
			return;
		}
		createRule.mutate(payload, { onSuccess: onClose });
	}

	return (
		<Dialog
			open
			title="New loyalty rule"
			description="Rules are append-only. The new rule applies from its effective date; historical rules never change."
			onClose={onClose}
			closeDisabled={createRule.isPending}
		>
			<form
				onSubmit={handleSubmit}
				className="space-y-3"
				aria-label="Loyalty rule form"
			>
				<div className="grid gap-3 sm:grid-cols-2">
					<div className="space-y-1">
						<Label htmlFor="loyalty-earn-rate">Points per KES 100</Label>
						<Input
							id="loyalty-earn-rate"
							type="number"
							inputMode="numeric"
							value={draft.earnRate}
							onChange={(event) => update("earnRate", event.target.value)}
							aria-invalid={Boolean(errors.earnRate)}
						/>
						{errors.earnRate ? <FieldError message={errors.earnRate} /> : null}
					</div>
					<div className="space-y-1">
						<Label htmlFor="loyalty-redeem-value">
							Redemption value per point (KES)
						</Label>
						<Input
							id="loyalty-redeem-value"
							inputMode="decimal"
							value={draft.redeemValue}
							onChange={(event) => update("redeemValue", event.target.value)}
							aria-invalid={Boolean(errors.redeemValue)}
						/>
						{errors.redeemValue ? (
							<FieldError message={errors.redeemValue} />
						) : null}
					</div>
					<div className="space-y-1">
						<Label htmlFor="loyalty-min-points">Minimum points to redeem</Label>
						<Input
							id="loyalty-min-points"
							type="number"
							inputMode="numeric"
							value={draft.minPoints}
							onChange={(event) => update("minPoints", event.target.value)}
							aria-invalid={Boolean(errors.minPoints)}
						/>
						{errors.minPoints ? (
							<FieldError message={errors.minPoints} />
						) : null}
					</div>
					<div className="space-y-1">
						<Label htmlFor="loyalty-max-percent">Max % of sale</Label>
						<Input
							id="loyalty-max-percent"
							type="number"
							inputMode="numeric"
							value={draft.maxPercent}
							onChange={(event) => update("maxPercent", event.target.value)}
							aria-invalid={Boolean(errors.maxPercent)}
						/>
						{errors.maxPercent ? (
							<FieldError message={errors.maxPercent} />
						) : null}
					</div>
					<div className="space-y-1">
						<Label htmlFor="loyalty-effective-from">Effective from</Label>
						<Input
							id="loyalty-effective-from"
							type="date"
							value={draft.effectiveFrom}
							onChange={(event) => update("effectiveFrom", event.target.value)}
							aria-invalid={Boolean(errors.effectiveFrom)}
						/>
						{errors.effectiveFrom ? (
							<FieldError message={errors.effectiveFrom} />
						) : null}
					</div>
					<div className="space-y-1">
						<Label htmlFor="loyalty-effective-to">
							Effective to (optional)
						</Label>
						<Input
							id="loyalty-effective-to"
							type="date"
							value={draft.effectiveTo}
							onChange={(event) => update("effectiveTo", event.target.value)}
							aria-invalid={Boolean(errors.effectiveTo)}
						/>
						{errors.effectiveTo ? (
							<FieldError message={errors.effectiveTo} />
						) : null}
					</div>
				</div>

				{createRule.error ? (
					<p
						role="alert"
						className="border-destructive/40 bg-destructive/5 text-destructive border p-3 text-sm"
					>
						{getErrorMessage(createRule.error)}
					</p>
				) : null}

				<div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
					<Button
						type="button"
						variant="outline"
						className="min-h-11"
						onClick={onClose}
						disabled={createRule.isPending}
					>
						Cancel
					</Button>
					<Button
						type="submit"
						className="min-h-11"
						disabled={
							Boolean(Object.keys(errors).length) || createRule.isPending
						}
					>
						{createRule.isPending ? "Creating…" : "Create rule"}
					</Button>
				</div>
			</form>
		</Dialog>
	);
}

/** Effective-dated loyalty rules; only an OWNER may append a new rule. */
export function LoyaltyScreen() {
	const account = useAdminAccount();
	const rules = useLoyaltyRules();
	const isOwner = hasRole(account.data?.roles ?? [], "OWNER");
	const [creating, setCreating] = useState(false);
	const now = new Date();

	return (
		<div className="space-y-6">
			<AdminPageHeader
				title="Loyalty"
				description="Effective-dated earning and redemption rules. History is read-only; changing a rate means adding a new rule."
			/>

			{isOwner ? (
				<Button
					type="button"
					className="min-h-11"
					onClick={() => setCreating(true)}
				>
					New rule
				</Button>
			) : null}

			{rules.isPending ? (
				<Skeleton className="h-40 w-full" />
			) : rules.error ? (
				<StaffErrorState
					error={rules.error}
					title="Could not load loyalty rules"
					onRetry={() => rules.refetch()}
				/>
			) : rules.data.length === 0 ? (
				<p className="text-muted-foreground text-sm">
					No loyalty rules are configured yet.
				</p>
			) : (
				<div className="overflow-x-auto border">
					<table className="w-full min-w-[40rem] text-sm">
						<caption className="sr-only">Loyalty rules</caption>
						<thead className="bg-muted/50 text-left">
							<tr>
								<th scope="col" className="p-3 font-medium">
									Effective
								</th>
								<th scope="col" className="p-3 font-medium">
									Earn
								</th>
								<th scope="col" className="p-3 font-medium">
									Point value
								</th>
								<th scope="col" className="p-3 font-medium">
									Minimum
								</th>
								<th scope="col" className="p-3 font-medium">
									Max %
								</th>
							</tr>
						</thead>
						<tbody>
							{rules.data.map((rule) => (
								<tr key={rule.id} className="border-t align-top">
									<td className="p-3">
										<div className="flex flex-wrap items-center gap-2">
											<span>{formatAdminDate(rule.effectiveFrom)}</span>
											{rule.effectiveTo ? (
												<span className="text-muted-foreground">
													→ {formatAdminDate(rule.effectiveTo)}
												</span>
											) : (
												<span className="text-muted-foreground">→ open</span>
											)}
											{isCurrent(rule, now) ? (
												<span className="border-border border px-2 py-0.5 text-xs">
													Current
												</span>
											) : null}
										</div>
										<p className="text-muted-foreground mt-1 text-xs">
											Added {formatAdminDateTime(rule.createdAt)}
										</p>
									</td>
									<td className="p-3">
										{rule.earnRatePointsPerHundred} pt per KES 100
									</td>
									<td className="p-3">
										{formatKes(rule.redeemValueMinorPerPoint)} per point
									</td>
									<td className="p-3">{rule.minRedeemPoints} points</td>
									<td className="p-3">{rule.maxRedeemPercent}%</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>
			)}

			{creating ? <NewRuleDialog onClose={() => setCreating(false)} /> : null}
		</div>
	);
}
