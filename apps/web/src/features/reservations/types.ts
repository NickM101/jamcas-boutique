import type { AppRouter } from "@jamcas-boutique/api/routers/index";
import type { inferRouterOutputs } from "@trpc/server";

/**
 * Reservation view types are derived from the API router so the web app never
 * invents stock, price, capacity or status data of its own.
 */
type RouterOutputs = inferRouterOutputs<AppRouter>;

export type ReservationAvailability =
	RouterOutputs["reservations"]["availability"];
export type AvailabilitySlot = ReservationAvailability["slots"][number];
export type CustomerReservation = RouterOutputs["reservations"]["mine"][number];
export type ReservationStatus = CustomerReservation["status"];

/** The subset of a reservation the account list needs to render. */
export type ReservationSummary = {
	id: string;
	reference: string;
	status: ReservationStatus;
	expiresAt?: string | Date | null;
	appointment: {
		startAt: string | Date;
		endAt: string | Date;
	};
	branch: { id: string; name: string };
	items: Array<{
		id: string;
		quantity: number;
		sku: string;
		size: string | null;
		colour: string | null;
		productName: string;
	}>;
};

/** The selected catalogue variant, with branch availability from the API. */
export type BookableVariant = {
	id: string;
	sku: string;
	size: string | null;
	colour: string | null;
	available: number;
};
