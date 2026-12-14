"use client";

import { Button } from "@jamcas-boutique/ui/components/button";
import { Skeleton } from "@jamcas-boutique/ui/components/skeleton";
import { useState } from "react";

import { getErrorMessage } from "./errors";
import { ReservationList } from "./reservation-list";
import { useCancelReservation, useMyReservations } from "./use-reservations";

/** Signed-in customer reservation history with cancel support. */
export function AccountReservations() {
	const reservations = useMyReservations();
	const cancelReservation = useCancelReservation();
	const [cancelPendingId, setCancelPendingId] = useState<string | null>(null);

	function handleCancel(reservationId: string) {
		cancelReservation.reset();
		setCancelPendingId(reservationId);
		cancelReservation.mutate(
			{ reservationId },
			{ onSettled: () => setCancelPendingId(null) },
		);
	}

	if (reservations.isPending) {
		return (
			<div className="space-y-2" role="status" aria-busy="true">
				<span className="sr-only">Loading reservations</span>
				<Skeleton className="h-40 w-full" />
				<Skeleton className="h-40 w-full" />
			</div>
		);
	}

	if (reservations.error) {
		return (
			<div
				role="alert"
				className="border-destructive/40 bg-destructive/5 space-y-3 border p-4"
			>
				<h2 className="text-lg font-semibold">
					Could not load your reservations
				</h2>
				<p className="text-muted-foreground text-sm">
					{getErrorMessage(reservations.error)}
				</p>
				<Button
					variant="outline"
					className="min-h-11"
					onClick={() => reservations.refetch()}
				>
					Try again
				</Button>
			</div>
		);
	}

	return (
		<div className="space-y-4">
			{cancelReservation.error ? (
				<p
					role="alert"
					className="border-destructive/40 bg-destructive/5 border p-3 text-sm"
				>
					{getErrorMessage(cancelReservation.error)}
				</p>
			) : null}
			<ReservationList
				reservations={reservations.data ?? []}
				onCancel={handleCancel}
				cancelPendingId={cancelPendingId}
			/>
		</div>
	);
}
