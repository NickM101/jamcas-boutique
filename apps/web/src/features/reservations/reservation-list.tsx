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
import { cn } from "@jamcas-boutique/ui/lib/utils";
import { CalendarClock } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { PriorityFeeBadge } from "@/components/priority-fee-badge";
import { EmptyIllustration } from "@/components/store/empty-illustration";
import { formatKes } from "@/lib/money";

import { formatAppointmentDateTime, formatVariant } from "./format";
import { ReservationStatusBadge } from "./reservation-status-badge";
import { isActiveReservation } from "./status";
import type { ReservationStatus, ReservationSummary } from "./types";

const ACCENT_CLASSES: Record<ReservationStatus, string> = {
	PENDING: "border-l-amber-500",
	CONFIRMED: "border-l-blue-500",
	READY: "border-l-emerald-500",
	COMPLETED: "border-l-muted-foreground/40",
	CANCELLED: "border-l-muted-foreground/40",
	EXPIRED: "border-l-muted-foreground/40",
	NO_SHOW: "border-l-destructive/60",
};

/** What happens next for an active fitting, in one line. */
const NEXT_STEP: Partial<
	Record<
		ReservationStatus,
		{ title: string; detail: string; panelClass: string }
	>
> = {
	PENDING: {
		title: "We're confirming your fitting",
		detail:
			"The items are held for you — we'll let you know when it's confirmed.",
		panelClass: "border-amber-500/30 bg-amber-500/5",
	},
	CONFIRMED: {
		title: "Fitting booked",
		detail: "Please arrive a few minutes before your appointment.",
		panelClass: "border-blue-500/30 bg-blue-500/5",
	},
	READY: {
		title: "Your fitting pieces are ready",
		detail: "Please come in and ask for your reservation reference.",
		panelClass: "border-emerald-500/30 bg-emerald-500/5",
	},
};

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
					<EmptyMedia>
						<EmptyIllustration kind="reservations" />
					</EmptyMedia>
					<EmptyTitle>No reservations yet</EmptyTitle>
					<EmptyDescription>
						When you reserve a fitting, it will appear here. Browse the shop to
						find a piece.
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
							className={cn(
								"bg-card space-y-3 border border-l-4 p-4",
								ACCENT_CLASSES[reservation.status],
								!isActiveReservation(reservation.status) &&
									reservation.status !== "COMPLETED" &&
									"bg-muted/20",
							)}
						>
							<div className="flex flex-wrap items-start justify-between gap-2">
								<div className="space-y-1">
									<h2 id={headingId} className="font-mono text-sm font-medium">
										{reservation.reference}
									</h2>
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

							{NEXT_STEP[reservation.status] ? (
								<div
									className={cn(
										"flex items-start gap-2.5 border p-3",
										NEXT_STEP[reservation.status]?.panelClass,
									)}
								>
									<CalendarClock
										aria-hidden="true"
										className="mt-0.5 size-4 shrink-0"
									/>
									<p className="text-sm">
										<span className="font-medium">
											{NEXT_STEP[reservation.status]?.title}
										</span>
										<span className="text-muted-foreground">
											{" "}
											— {NEXT_STEP[reservation.status]?.detail}
										</span>
									</p>
								</div>
							) : reservation.status === "COMPLETED" ? (
								<p className="text-muted-foreground text-sm">
									This fitting is complete — thank you for visiting.
								</p>
							) : null}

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
