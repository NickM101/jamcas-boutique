"use client";

import { Button } from "@jamcas-boutique/ui/components/button";
import {
	Empty,
	EmptyDescription,
	EmptyHeader,
	EmptyTitle,
} from "@jamcas-boutique/ui/components/empty";
import { useState } from "react";

import { PriorityFeeBadge } from "@/components/priority-fee-badge";
import { formatKes } from "@/lib/money";

import { formatAppointmentDateTime, formatVariant } from "./format";
import { ReservationStatusBadge } from "./reservation-status-badge";
import { isActiveReservation } from "./status";
import type { ReservationSummary } from "./types";

type ReservationListProps = {
	reservations: ReservationSummary[];
	onCancel: (reservationId: string) => void;
	cancelPendingId?: string | null;
	timeZone?: string;
};

/**
 * Customer reservation cards. Cancelling is a two-step, explicit action and
 * is only offered while the reservation is still active.
 */
export function ReservationList({
	reservations,
	onCancel,
	cancelPendingId = null,
	timeZone,
}: ReservationListProps) {
	const [cancelTargetId, setCancelTargetId] = useState<string | null>(null);

	if (reservations.length === 0) {
		return (
			<Empty className="border">
				<EmptyHeader>
					<EmptyTitle>No reservations yet</EmptyTitle>
					<EmptyDescription>
						When you reserve a fitting, it will appear here. Browse the shop to
						find a piece.
					</EmptyDescription>
				</EmptyHeader>
			</Empty>
		);
	}

	return (
		<ul className="space-y-4">
			{reservations.map((reservation) => {
				const confirming = cancelTargetId === reservation.id;
				const pending = cancelPendingId === reservation.id;
				const headingId = `reservation-${reservation.id}`;

				return (
					<li key={reservation.id}>
						<article
							aria-labelledby={headingId}
							className="space-y-3 border p-4"
						>
							<div className="flex flex-wrap items-start justify-between gap-2">
								<div className="space-y-1">
									<h2 id={headingId} className="font-mono text-sm font-medium">
										{reservation.reference}
									</h2>
									<p className="text-muted-foreground text-xs">
										{reservation.branch.name}
									</p>
								</div>
								<ReservationStatusBadge status={reservation.status} />
							</div>

							<p className="text-sm">
								<span className="text-muted-foreground">Fitting: </span>
								{formatAppointmentDateTime(
									reservation.appointment.startAt,
									timeZone,
								)}
							</p>

							{reservation.priorityFeeStatus !== "NONE" ? (
								<div className="flex flex-wrap items-center gap-2 text-sm">
									<span className="text-muted-foreground">
										Priority fitting fee:
									</span>
									<span>{formatKes(reservation.priorityFeeMinor)}</span>
									<PriorityFeeBadge status={reservation.priorityFeeStatus} />
								</div>
							) : null}

							{reservation.items.length > 0 ? (
								<ul className="space-y-1">
									{reservation.items.map((item) => (
										<li key={item.id} className="text-sm">
											<span className="font-medium">{item.productName}</span>
											<span className="text-muted-foreground">
												{" · "}
												{formatVariant(item.size, item.colour)} · Qty{" "}
												{item.quantity}
											</span>
											<span className="text-muted-foreground block text-xs">
												{item.sku}
											</span>
										</li>
									))}
								</ul>
							) : null}

							{isActiveReservation(reservation.status) ? (
								confirming ? (
									<fieldset
										aria-label={`Confirm cancellation of ${reservation.reference}`}
										className="space-y-2 border-t pt-3"
									>
										<legend className="sr-only">
											Confirm cancellation of {reservation.reference}
										</legend>
										<p className="text-sm">
											Cancel this reservation? The items held for you will be
											released.
										</p>
										<div className="flex flex-col gap-2 sm:flex-row">
											<Button
												variant="destructive"
												className="min-h-11"
												aria-label={`Confirm cancellation of ${reservation.reference}`}
												disabled={pending}
												onClick={() => onCancel(reservation.id)}
											>
												{pending ? "Cancelling…" : "Confirm cancellation"}
											</Button>
											<Button
												variant="outline"
												className="min-h-11"
												disabled={pending}
												onClick={() => setCancelTargetId(null)}
											>
												Keep reservation
											</Button>
										</div>
									</fieldset>
								) : (
									<Button
										variant="outline"
										className="min-h-11"
										aria-label={`Cancel reservation ${reservation.reference}`}
										disabled={pending}
										onClick={() => setCancelTargetId(reservation.id)}
									>
										Cancel reservation
									</Button>
								)
							) : null}
						</article>
					</li>
				);
			})}
		</ul>
	);
}
