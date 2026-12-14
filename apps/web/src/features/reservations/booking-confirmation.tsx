import { Button, buttonVariants } from "@jamcas-boutique/ui/components/button";
import Link from "next/link";

import { formatAppointmentDateTime } from "./format";
import { ReservationStatusBadge } from "./reservation-status-badge";
import type { ReservationStatus } from "./types";

type ConfirmationReservation = {
	reference: string;
	status: ReservationStatus;
	appointment: {
		startAt: string | Date;
		endAt: string | Date;
	};
};

type BookingConfirmationProps = {
	reservation: ConfirmationReservation;
	branchName: string;
	timeZone?: string;
	onBookAnother?: () => void;
};

/** Shown after `reservations.create` succeeds. Displays only API-returned data. */
export function BookingConfirmation({
	reservation,
	branchName,
	timeZone,
	onBookAnother,
}: BookingConfirmationProps) {
	return (
		<section
			aria-labelledby="booking-confirmation-heading"
			className="space-y-3 border border-emerald-500/40 bg-emerald-500/5 p-4"
		>
			<h2 id="booking-confirmation-heading" className="text-lg font-semibold">
				Fitting reserved
			</h2>
			<p className="text-sm">
				Your fitting at {branchName} is booked. Keep your reference handy.
			</p>

			<dl className="grid gap-2 text-sm">
				<div className="flex flex-wrap items-center justify-between gap-2">
					<dt className="text-muted-foreground">Reference</dt>
					<dd className="font-mono font-medium">{reservation.reference}</dd>
				</div>
				<div className="flex flex-wrap items-center justify-between gap-2">
					<dt className="text-muted-foreground">Branch</dt>
					<dd>{branchName}</dd>
				</div>
				<div className="flex flex-wrap items-center justify-between gap-2">
					<dt className="text-muted-foreground">Appointment</dt>
					<dd>
						{formatAppointmentDateTime(
							reservation.appointment.startAt,
							timeZone,
						)}
					</dd>
				</div>
				<div className="flex flex-wrap items-center justify-between gap-2">
					<dt className="text-muted-foreground">Status</dt>
					<dd>
						<ReservationStatusBadge status={reservation.status} />
					</dd>
				</div>
			</dl>

			<div className="flex flex-col gap-2 sm:flex-row">
				<Link
					href="/account/reservations"
					className={buttonVariants({ className: "min-h-11" })}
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
