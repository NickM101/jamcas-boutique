import { Button, buttonVariants } from "@jamcas-boutique/ui/components/button";
import { Check } from "lucide-react";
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
	timeZone?: string;
	onBookAnother?: () => void;
};

/** Shown after `reservations.create` succeeds. Displays only API-returned data. */
export function BookingConfirmation({
	reservation,
	timeZone,
	onBookAnother,
}: BookingConfirmationProps) {
	return (
		<section
			aria-labelledby="booking-confirmation-heading"
			className="animate-in fade-in slide-in-from-bottom-2 space-y-3 border border-emerald-500/40 bg-emerald-500/5 p-4 duration-300 motion-reduce:animate-none"
		>
			<div className="flex items-center gap-3">
				<span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
					<Check aria-hidden="true" className="animate-check-pop size-5" />
				</span>
				<h2 id="booking-confirmation-heading" className="text-lg font-semibold">
					Fitting reserved
				</h2>
			</div>
			<p className="text-sm">
				Your fitting is booked. Keep your reference handy.
			</p>

			<dl className="grid gap-2 text-sm">
				<div className="flex flex-wrap items-center justify-between gap-2">
					<dt className="text-muted-foreground">Reference</dt>
					<dd className="font-mono font-medium">{reservation.reference}</dd>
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
