import { describe, expect, it } from "vitest";

import { findActiveReservationForVariant } from "./status";
import type { ReservationStatus } from "./types";

const reservation = (status: ReservationStatus, variantId: string) =>
	({
		status,
		items: [{ variantId }],
	}) as const;

describe("findActiveReservationForVariant", () => {
	it("finds an active reservation holding the variant", () => {
		const reservations = [
			reservation("CANCELLED", "v1"),
			reservation("CONFIRMED", "v1"),
		];

		expect(findActiveReservationForVariant(reservations, "v1")).toBe(
			reservations[1],
		);
	});

	it("treats pending and ready fittings as reserved", () => {
		for (const status of ["PENDING", "READY"] as const) {
			const reservations = [reservation(status, "v1")];
			expect(findActiveReservationForVariant(reservations, "v1")).toBe(
				reservations[0],
			);
		}
	});

	it("ignores finished reservations and other variants", () => {
		const reservations = [
			reservation("COMPLETED", "v1"),
			reservation("EXPIRED", "v1"),
			reservation("NO_SHOW", "v1"),
			reservation("CONFIRMED", "v2"),
		];

		expect(findActiveReservationForVariant(reservations, "v1")).toBeUndefined();
	});

	it("returns undefined without loaded reservations", () => {
		expect(findActiveReservationForVariant(undefined, "v1")).toBeUndefined();
		expect(findActiveReservationForVariant([], "v1")).toBeUndefined();
	});
});
