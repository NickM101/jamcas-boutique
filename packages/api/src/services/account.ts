import type { Database } from "@jamcas-boutique/db";
import { branches, userRoles } from "@jamcas-boutique/db/schema/branches";
import {
	customerMeasurementProfiles,
	customerProfiles,
} from "@jamcas-boutique/db/schema/customers";
import { loyaltyAccounts } from "@jamcas-boutique/db/schema/loyalty";
import { notifications } from "@jamcas-boutique/db/schema/notifications";
import {
	appointments,
	reservations,
} from "@jamcas-boutique/db/schema/reservations";
import { sales } from "@jamcas-boutique/db/schema/sales";
import { and, asc, desc, eq, gte, inArray, isNull, sql } from "drizzle-orm";

import { getOrCreateCustomerProfile } from "./customer-profile";
import { ServiceError } from "./errors";
import { normalisePhone } from "./stock-notifications";

/** Reservation statuses that can still be upcoming (mirrors the web app). */
const ACTIVE_RESERVATION_STATUSES = ["PENDING", "CONFIRMED", "READY"] as const;

const PROFILE_FIELDS = {
	id: customerProfiles.id,
	fullName: customerProfiles.fullName,
	phone: customerProfiles.phone,
	notes: customerProfiles.notes,
	engagementOptOut: customerProfiles.engagementOptOut,
	createdAt: customerProfiles.createdAt,
	updatedAt: customerProfiles.updatedAt,
} as const;

/**
 * Account overview for the signed-in user's dashboard.
 *
 * Roles come from `user_roles` (P-007) with branch names resolved for display;
 * a NULL branch means all branches. The customer profile is optional: it only
 * exists after the user's first reservation or profile update.
 *
 * The summary aggregates what the account home shows at a glance. Every query
 * is scoped to the caller (profile id / recipient user id), so no other
 * customer's data can leak into the counts.
 */
export async function getAccountOverview(db: Database, userId: string) {
	const roles = await db
		.select({
			role: userRoles.role,
			branchId: userRoles.branchId,
			branchName: branches.name,
		})
		.from(userRoles)
		.leftJoin(branches, eq(branches.id, userRoles.branchId))
		.where(eq(userRoles.userId, userId))
		.orderBy(asc(userRoles.role));

	const [customerProfile] = await db
		.select(PROFILE_FIELDS)
		.from(customerProfiles)
		.where(eq(customerProfiles.userId, userId));

	const [unreadRow] = await db
		.select({ unread: sql<number>`count(*)::int` })
		.from(notifications)
		.where(
			and(
				eq(notifications.recipientUserId, userId),
				isNull(notifications.readAt),
			),
		);

	if (!customerProfile) {
		return {
			roles,
			customerProfile: null,
			summary: {
				loyaltyPointsBalance: 0,
				loyaltyPointsHeld: 0,
				unreadNotificationCount: unreadRow?.unread ?? 0,
				latestMeasurementAt: null as Date | null,
				upcomingReservation: null as {
					reference: string;
					status: (typeof ACTIVE_RESERVATION_STATUSES)[number];
					startAt: Date;
				} | null,
				orderCount: 0,
			},
		};
	}

	const now = new Date();
	const [loyalty, latestMeasurement, upcoming, orderRows] = await Promise.all([
		db
			.select({
				pointsBalance: loyaltyAccounts.pointsBalance,
				pointsHeld: loyaltyAccounts.pointsHeld,
			})
			.from(loyaltyAccounts)
			.where(eq(loyaltyAccounts.customerProfileId, customerProfile.id)),
		db
			.select({ recordedAt: customerMeasurementProfiles.recordedAt })
			.from(customerMeasurementProfiles)
			.where(
				eq(customerMeasurementProfiles.customerProfileId, customerProfile.id),
			)
			.orderBy(
				desc(customerMeasurementProfiles.recordedAt),
				desc(customerMeasurementProfiles.createdAt),
			)
			.limit(1),
		db
			.select({
				reference: reservations.reference,
				status: reservations.status,
				startAt: appointments.startAt,
			})
			.from(reservations)
			.innerJoin(appointments, eq(appointments.id, reservations.appointmentId))
			.where(
				and(
					eq(reservations.customerProfileId, customerProfile.id),
					inArray(reservations.status, [...ACTIVE_RESERVATION_STATUSES]),
					gte(appointments.startAt, now),
				),
			)
			.orderBy(asc(appointments.startAt))
			.limit(1),
		db
			.select({ count: sql<number>`count(*)::int` })
			.from(sales)
			.where(eq(sales.customerProfileId, customerProfile.id)),
	]);

	const [nextReservation] = upcoming;
	const [latest] = latestMeasurement;

	return {
		roles,
		customerProfile,
		summary: {
			loyaltyPointsBalance: loyalty[0]?.pointsBalance ?? 0,
			loyaltyPointsHeld: loyalty[0]?.pointsHeld ?? 0,
			unreadNotificationCount: unreadRow?.unread ?? 0,
			latestMeasurementAt: latest?.recordedAt ?? null,
			upcomingReservation: nextReservation ?? null,
			orderCount: orderRows[0]?.count ?? 0,
		},
	};
}

export type UpdateCustomerProfileInput = {
	fullName?: string | null;
	phone?: string | null;
	notes?: string | null;
};

const MAX_FULL_NAME_LENGTH = 120;
const MAX_NOTES_LENGTH = 1000;

/**
 * Update the signed-in customer's own profile (name as entered at booking,
 * phone, notes), creating the profile on first use. Only fields present in
 * the input are touched; an empty string clears a nullable field. The phone
 * is normalised the same way as stock-notification numbers so POS lookup and
 * reservations see one canonical form.
 */
export async function updateCustomerProfile(
	db: Database,
	userId: string,
	input: UpdateCustomerProfileInput,
) {
	const updates: Partial<UpdateCustomerProfileInput> = {};

	if (input.fullName !== undefined) {
		const fullName = input.fullName === null ? "" : input.fullName.trim();
		if (fullName.length > MAX_FULL_NAME_LENGTH) {
			throw new ServiceError(
				"BAD_REQUEST",
				`Name must be ${MAX_FULL_NAME_LENGTH} characters or fewer`,
			);
		}
		if (fullName && fullName.length < 2) {
			throw new ServiceError(
				"BAD_REQUEST",
				"Name must be at least 2 characters",
			);
		}
		updates.fullName = fullName || null;
	}

	if (input.phone !== undefined) {
		const phone = input.phone === null ? "" : normalisePhone(input.phone);
		if (phone && !/^\+?\d{7,15}$/.test(phone)) {
			throw new ServiceError("BAD_REQUEST", "Enter a valid phone number");
		}
		updates.phone = phone || null;
	}

	if (input.notes !== undefined) {
		const notes = input.notes === null ? "" : input.notes.trim();
		if (notes.length > MAX_NOTES_LENGTH) {
			throw new ServiceError(
				"BAD_REQUEST",
				`Notes must be ${MAX_NOTES_LENGTH} characters or fewer`,
			);
		}
		updates.notes = notes || null;
	}

	if (Object.keys(updates).length === 0) {
		throw new ServiceError("BAD_REQUEST", "Nothing to update");
	}

	const profile = await getOrCreateCustomerProfile(db, userId);
	const [updated] = await db
		.update(customerProfiles)
		.set(updates)
		.where(eq(customerProfiles.id, profile.id))
		.returning(PROFILE_FIELDS);
	if (!updated) {
		throw new ServiceError("NOT_FOUND", "Customer profile not found");
	}
	return updated;
}
