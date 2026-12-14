"use client";

import { Button } from "@jamcas-boutique/ui/components/button";
import {
	Empty,
	EmptyDescription,
	EmptyHeader,
	EmptyTitle,
} from "@jamcas-boutique/ui/components/empty";

import { formatDateTime } from "@/app/staff/_lib/format";

import { ReservationStatusBadge } from "./reservation-status-badge";
import type { ReservationListItem } from "./types";

type ReservationListProps = {
	reservations: ReservationListItem[];
	onSelect: (reservation: ReservationListItem) => void;
};

function customerLabel(reservation: ReservationListItem): string {
	const { fullName, phone } = reservation.customerProfile;
	return fullName ?? phone ?? "Unnamed customer";
}

function itemCount(reservation: ReservationListItem): number {
	return reservation.items.reduce((total, item) => total + item.quantity, 0);
}

function isHoldExpired(reservation: ReservationListItem): boolean {
	if (!reservation.expiresAt) {
		return false;
	}
	const expiresAt =
		reservation.expiresAt instanceof Date
			? reservation.expiresAt
			: new Date(reservation.expiresAt);
	return (
		!Number.isNaN(expiresAt.getTime()) &&
		expiresAt.getTime() < Date.now() &&
		["PENDING", "CONFIRMED", "READY"].includes(reservation.status)
	);
}

export function ReservationList({
	reservations,
	onSelect,
}: ReservationListProps) {
	if (reservations.length === 0) {
		return (
			<Empty className="border">
				<EmptyHeader>
					<EmptyTitle>No reservations found</EmptyTitle>
					<EmptyDescription>
						No reservations match this branch, status or date. Change the
						filters to see more.
					</EmptyDescription>
				</EmptyHeader>
			</Empty>
		);
	}

	return (
		<ul className="space-y-3">
			{reservations.map((reservation) => {
				const count = itemCount(reservation);
				const expired = isHoldExpired(reservation);
				return (
					<li key={reservation.id}>
						<article
							aria-labelledby={`reservation-${reservation.id}`}
							className="space-y-3 border p-4"
						>
							<div className="flex flex-wrap items-start justify-between gap-2">
								<div>
									<h3
										id={`reservation-${reservation.id}`}
										className="font-medium"
									>
										{reservation.reference}
									</h3>
									<p className="text-muted-foreground text-xs">
										{reservation.branch.name}
									</p>
								</div>
								<ReservationStatusBadge status={reservation.status} />
							</div>

							<dl className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
								<div>
									<dt className="text-muted-foreground text-xs">Customer</dt>
									<dd>{customerLabel(reservation)}</dd>
									{reservation.customerProfile.phone ? (
										<dd className="text-muted-foreground text-xs">
											{reservation.customerProfile.phone}
										</dd>
									) : null}
								</div>
								<div>
									<dt className="text-muted-foreground text-xs">Appointment</dt>
									<dd>{formatDateTime(reservation.appointment.startAt)}</dd>
								</div>
								<div>
									<dt className="text-muted-foreground text-xs">Items</dt>
									<dd>
										{count} {count === 1 ? "item" : "items"}
									</dd>
								</div>
								<div>
									<dt className="text-muted-foreground text-xs">Hold expiry</dt>
									<dd className={expired ? "text-destructive" : undefined}>
										{reservation.expiresAt
											? `${expired ? "Expired" : "Expires"} ${formatDateTime(
													reservation.expiresAt,
												)}`
											: "No hold expiry"}
									</dd>
								</div>
							</dl>

							<Button
								type="button"
								variant="outline"
								className="min-h-11"
								onClick={() => onSelect(reservation)}
								aria-label={`View reservation ${reservation.reference}`}
							>
								View details
							</Button>
						</article>
					</li>
				);
			})}
		</ul>
	);
}
