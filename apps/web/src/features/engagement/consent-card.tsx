"use client";

import { Button } from "@jamcas-boutique/ui/components/button";
import { Checkbox } from "@jamcas-boutique/ui/components/checkbox";
import { Label } from "@jamcas-boutique/ui/components/label";
import { Skeleton } from "@jamcas-boutique/ui/components/skeleton";
import { useState } from "react";

import { getEngagementErrorMessage } from "./errors";
import {
	useEngagementConsent,
	useSetEngagementConsent,
} from "./use-engagement";

/**
 * Consent and plain-language notice for browsing-based personalisation.
 *
 * Turning tracking off is destructive (the API deletes the stored event
 * history), so it is confirmed before anything is submitted.
 */
export function EngagementConsentCard() {
	const consent = useEngagementConsent();
	const setConsent = useSetEngagementConsent();
	const [confirmingOptOut, setConfirmingOptOut] = useState(false);

	if (consent.isPending) {
		return (
			<div className="space-y-2" role="status" aria-busy="true">
				<span className="sr-only">Loading privacy settings</span>
				<Skeleton className="h-24 w-full" />
			</div>
		);
	}

	if (consent.isError) {
		return (
			<div
				role="alert"
				className="border-destructive/40 bg-destructive/5 space-y-3 border p-4"
			>
				<h2 className="text-lg font-semibold">
					Could not load privacy settings
				</h2>
				<p className="text-muted-foreground text-sm">
					{getEngagementErrorMessage(consent.error)}
				</p>
				<Button
					variant="outline"
					className="min-h-11"
					onClick={() => consent.refetch()}
				>
					Try again
				</Button>
			</div>
		);
	}

	const trackingOn = !consent.data.optOut;

	function turnTrackingOn() {
		setConsent.mutate({ optOut: false });
	}

	function confirmOptOut() {
		setConsent.mutate(
			{ optOut: true },
			{ onSuccess: () => setConfirmingOptOut(false) },
		);
	}

	return (
		<section aria-labelledby="privacy-heading" className="space-y-3 border p-4">
			<h2 id="privacy-heading" className="text-lg font-semibold">
				Personalisation and privacy
			</h2>
			<p className="text-muted-foreground text-sm">
				When you are signed in we may record what you browse to suggest pieces
				you might like: product, occasion and category views, and search terms.
				We never track you anonymously and never share this with third parties.
				History is kept for 90 days.
			</p>

			{setConsent.error ? (
				<p
					role="alert"
					className="border-destructive/40 bg-destructive/5 border p-3 text-sm"
				>
					{getEngagementErrorMessage(setConsent.error)}
				</p>
			) : null}

			<div className="flex items-start gap-3">
				<Checkbox
					id="engagement-consent"
					checked={trackingOn}
					disabled={setConsent.isPending}
					onCheckedChange={(checked) => {
						if (checked) {
							turnTrackingOn();
						} else {
							setConfirmingOptOut(true);
						}
					}}
				/>
				<div className="space-y-1">
					<Label htmlFor="engagement-consent">
						Use my browsing to personalise recommendations
					</Label>
					<p className="text-muted-foreground text-xs">
						{trackingOn
							? "Tracking is on. Turn it off to stop new events."
							: "Tracking is off. No browsing events are recorded."}
					</p>
				</div>
			</div>

			{confirmingOptOut ? (
				<fieldset
					aria-label="Confirm turning off tracking"
					className="space-y-2 border-t pt-3"
				>
					<legend className="sr-only">Confirm turning off tracking</legend>
					<p className="text-sm">
						Turning tracking off will delete your recorded browsing history.
						Recommendations will stop being personalised. Continue?
					</p>
					<div className="flex flex-col gap-2 sm:flex-row">
						<Button
							variant="destructive"
							className="min-h-11"
							disabled={setConsent.isPending}
							onClick={confirmOptOut}
						>
							{setConsent.isPending
								? "Turning off…"
								: "Turn off and delete history"}
						</Button>
						<Button
							variant="outline"
							className="min-h-11"
							disabled={setConsent.isPending}
							onClick={() => setConfirmingOptOut(false)}
						>
							Keep tracking
						</Button>
					</div>
				</fieldset>
			) : null}
		</section>
	);
}
