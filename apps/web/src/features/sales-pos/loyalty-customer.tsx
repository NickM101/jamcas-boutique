"use client";

import { Button } from "@jamcas-boutique/ui/components/button";
import { Input } from "@jamcas-boutique/ui/components/input";
import { Label } from "@jamcas-boutique/ui/components/label";
import { useId } from "react";

import { getErrorMessage } from "@/app/staff/_lib/errors";
import { formatPoints } from "@/features/loyalty/format";
import type {
	LoyaltyCustomer,
	LoyaltyRuleView,
} from "@/features/loyalty/types";
import { formatKes } from "@/lib/money";

type LoyaltyCustomerSectionProps = {
	/** Customer already attached to the sale, if any. */
	attached: LoyaltyCustomer | null;
	phone: string;
	onPhoneChange: (value: string) => void;
	onFind: () => void;
	lookupHasRun: boolean;
	lookupPending: boolean;
	lookupError: unknown;
	lookupResults: LoyaltyCustomer[];
	onAttach: (customer: LoyaltyCustomer) => void;
	onRemove: () => void;
	rule: LoyaltyRuleView | null;
	rulePending: boolean;
	ruleError: unknown;
	points: string;
	onPointsChange: (value: string) => void;
	pointsValueMinor: number;
	maxRedeemablePoints: number;
	pointsError: string | null;
};

function customerName(customer: LoyaltyCustomer): string {
	return customer.fullName ?? "Unnamed customer";
}

/** POS customer attachment and loyalty redemption editor. */
export function LoyaltyCustomerSection({
	attached,
	phone,
	onPhoneChange,
	onFind,
	lookupHasRun,
	lookupPending,
	lookupError,
	lookupResults,
	onAttach,
	onRemove,
	rule,
	rulePending,
	ruleError,
	points,
	onPointsChange,
	pointsValueMinor,
	maxRedeemablePoints,
	pointsError,
}: LoyaltyCustomerSectionProps) {
	const id = useId();

	return (
		<section className="space-y-3" aria-labelledby={`${id}-heading`}>
			<div>
				<h2 id={`${id}-heading`} className="text-lg font-semibold">
					Customer & loyalty
				</h2>
				<p className="text-muted-foreground text-sm">
					Attach a customer to award points, or redeem their balance as part of
					the payment.
				</p>
			</div>

			{attached ? (
				<div className="space-y-2 border p-3 text-sm">
					<div className="flex flex-wrap items-start justify-between gap-2">
						<div>
							<p className="font-medium">{customerName(attached)}</p>
							<p className="text-muted-foreground text-xs">
								{attached.phone ?? "No phone"} ·{" "}
								{formatPoints(attached.pointsBalance)} points
							</p>
						</div>
						<Button
							type="button"
							variant="outline"
							className="min-h-11"
							onClick={onRemove}
						>
							Remove
						</Button>
					</div>
				</div>
			) : (
				<div className="space-y-2 border p-3">
					<Label htmlFor={`${id}-phone`} className="text-xs">
						Customer phone
					</Label>
					<div className="flex flex-wrap gap-2">
						<Input
							id={`${id}-phone`}
							inputMode="tel"
							value={phone}
							onChange={(event) => onPhoneChange(event.target.value)}
							placeholder="+2547…"
							className="h-11 sm:max-w-xs"
						/>
						<Button
							type="button"
							className="min-h-11"
							onClick={onFind}
							disabled={phone.trim() === "" || lookupPending}
						>
							{lookupPending ? "Searching…" : "Find customer"}
						</Button>
					</div>

					{lookupError ? (
						<div role="alert" className="space-y-2 text-sm">
							<p className="text-destructive">{getErrorMessage(lookupError)}</p>
							<Button
								type="button"
								variant="outline"
								className="min-h-11"
								onClick={onFind}
							>
								Try again
							</Button>
						</div>
					) : lookupHasRun && !lookupPending && lookupResults.length === 0 ? (
						<p className="text-muted-foreground text-sm">
							No customer found with that phone number.
						</p>
					) : lookupHasRun && lookupResults.length > 0 ? (
						<ul className="space-y-2" aria-label="Customer search results">
							{lookupResults.map((customer) => (
								<li key={customer.customerProfileId}>
									<button
										type="button"
										onClick={() => onAttach(customer)}
										className="hover:bg-muted flex w-full flex-wrap items-baseline justify-between gap-2 border p-2 text-left text-sm"
									>
										<span className="font-medium">
											{customerName(customer)}
										</span>
										<span className="text-muted-foreground text-xs">
											{customer.phone ?? "No phone"} ·{" "}
											{formatPoints(customer.pointsBalance)} points
										</span>
									</button>
								</li>
							))}
						</ul>
					) : null}
				</div>
			)}

			{attached ? (
				rulePending ? (
					<p className="text-muted-foreground text-sm">
						Loading loyalty rules…
					</p>
				) : ruleError ? (
					<p role="alert" className="text-destructive text-sm">
						{getErrorMessage(ruleError)}
					</p>
				) : !rule ? (
					<p className="text-muted-foreground text-sm">
						Loyalty redemption is not configured.
					</p>
				) : (
					<div className="space-y-2 border p-3">
						<div className="flex flex-wrap items-baseline justify-between gap-2">
							<Label htmlFor={`${id}-points`} className="text-xs">
								Points to redeem
							</Label>
							<span className="text-muted-foreground text-xs">
								Balance {formatPoints(attached.pointsBalance)}
							</span>
						</div>
						<Input
							id={`${id}-points`}
							inputMode="numeric"
							value={points}
							onChange={(event) => onPointsChange(event.target.value)}
							placeholder="0"
							aria-invalid={Boolean(pointsError)}
							className="h-11 sm:max-w-xs"
						/>
						<p className="text-muted-foreground text-xs">
							Up to {formatPoints(maxRedeemablePoints)} points · worth{" "}
							{formatKes(pointsValueMinor)} · minimum{" "}
							{formatPoints(rule.minRedeemPoints)} points
						</p>
						{pointsError ? (
							<p role="alert" className="text-destructive text-sm">
								{pointsError}
							</p>
						) : null}
					</div>
				)
			) : null}
		</section>
	);
}
