"use client";

import { Button, buttonVariants } from "@jamcas-boutique/ui/components/button";
import Link from "next/link";

import { formatKes } from "@/lib/money";

import { getErrorMessage } from "./errors";
import { formatAppointmentDateTime } from "./format";
import type { PriorityPaymentInstructions } from "./types";
import { useConfirmPriorityPayment } from "./use-reservations";

type PriorityPaymentPanelProps = {
	instructions: PriorityPaymentInstructions;
	branchName: string;
	appointmentStartAt: string | Date;
	timeZone?: string;
	onBookAnother?: () => void;
};

/**
 * Pending priority fee after `reservations.create`.
 *
 * The reservation is held PENDING until the fee is confirmed. When the
 * provider returns an authorization URL the customer pays there; locally the
 * mock provider has no URL, so a clearly labelled test-mode button confirms
 * the payment through `reservations.confirmPriorityPayment`.
 */
export function PriorityPaymentPanel({
	instructions,
	branchName,
	appointmentStartAt,
	timeZone,
	onBookAnother,
}: PriorityPaymentPanelProps) {
	const confirmPayment = useConfirmPriorityPayment();
	const outcome = confirmPayment.data?.outcome;
	const confirmed = outcome === "CONFIRMED" || outcome === "ALREADY_CONFIRMED";

	return (
		<section
			aria-labelledby="priority-payment-heading"
			className="space-y-4 border border-amber-500/40 bg-amber-500/5 p-4"
		>
			<div className="space-y-1">
				<h2 id="priority-payment-heading" className="text-lg font-semibold">
					{confirmed
						? "Priority fitting confirmed"
						: "Priority fitting payment pending"}
				</h2>
				<p className="text-sm">
					Your fitting at {branchName} on{" "}
					{formatAppointmentDateTime(appointmentStartAt, timeZone)}{" "}
					{confirmed
						? "is confirmed."
						: "is held while the priority fee is pending."}
				</p>
			</div>

			<dl className="grid gap-2 text-sm">
				<div className="flex flex-wrap items-center justify-between gap-2">
					<dt className="text-muted-foreground">Reference</dt>
					<dd className="font-mono font-medium">{instructions.reference}</dd>
				</div>
				<div className="flex flex-wrap items-center justify-between gap-2">
					<dt className="text-muted-foreground">Priority fee</dt>
					<dd>{formatKes(instructions.amountMinor)}</dd>
				</div>
			</dl>

			<p className="text-muted-foreground text-xs">
				Priority fitting guarantees a slot even when the fitting is full. The
				fee is credited toward a purchase, and refunded if you cancel at least
				24 hours ahead.
			</p>

			{confirmed ? (
				<p
					role="status"
					className="border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm"
				>
					{outcome === "ALREADY_CONFIRMED"
						? "This priority fee was already confirmed. Your fitting is booked."
						: "Priority fee received. Your fitting is confirmed."}
				</p>
			) : (
				<>
					{outcome === "PENDING" ? (
						<p role="status" className="bg-muted/50 border p-3 text-sm">
							The provider has not cleared the payment yet. Try again in a
							moment.
						</p>
					) : null}
					{outcome === "FAILED" ? (
						<p
							role="alert"
							className="border-destructive/40 bg-destructive/5 text-destructive border p-3 text-sm"
						>
							The payment did not go through. Try again or pay at the branch.
						</p>
					) : null}
					{confirmPayment.error ? (
						<p
							role="alert"
							className="border-destructive/40 bg-destructive/5 text-destructive border p-3 text-sm"
						>
							{getErrorMessage(confirmPayment.error)}
						</p>
					) : null}

					{instructions.authorizationUrl ? (
						<a
							href={instructions.authorizationUrl}
							rel="noreferrer"
							className={buttonVariants({ className: "min-h-11" })}
						>
							Pay now
						</a>
					) : (
						<Button
							type="button"
							className="min-h-11"
							disabled={confirmPayment.isPending}
							onClick={() =>
								confirmPayment.mutate({ reference: instructions.reference })
							}
						>
							{confirmPayment.isPending
								? "Confirming…"
								: "Pay priority fee (test mode)"}
						</Button>
					)}
				</>
			)}

			<div className="flex flex-col gap-2 sm:flex-row">
				<Link
					href="/account/reservations"
					className={buttonVariants({
						variant: "outline",
						className: "min-h-11",
					})}
				>
					View my reservations
				</Link>
				{onBookAnother ? (
					<Button
						type="button"
						variant="outline"
						className="min-h-11"
						onClick={onBookAnother}
					>
						Book another time
					</Button>
				) : null}
			</div>
		</section>
	);
}
