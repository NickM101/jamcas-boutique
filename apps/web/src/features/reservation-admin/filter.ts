import type { ReservationListItem } from "./types";

/** Local calendar date (`YYYY-MM-DD`) of an appointment instant. */
export function appointmentDateKey(value: string | Date): string {
	const date = value instanceof Date ? value : new Date(value);
	if (Number.isNaN(date.getTime())) {
		return "";
	}
	const month = `${date.getMonth() + 1}`.padStart(2, "0");
	const day = `${date.getDate()}`.padStart(2, "0");
	return `${date.getFullYear()}-${month}-${day}`;
}

/**
 * Date filter over the loaded staff list page. `staffList` has no date input,
 * so filtering happens client-side on the appointment's local calendar date.
 */
export function filterReservationsByDate(
	reservations: ReservationListItem[],
	date: string,
): ReservationListItem[] {
	if (!date) {
		return reservations;
	}
	return reservations.filter(
		(reservation) =>
			appointmentDateKey(reservation.appointment.startAt) === date,
	);
}
