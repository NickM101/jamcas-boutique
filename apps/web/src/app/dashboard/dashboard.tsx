"use client";

import { buttonVariants } from "@jamcas-boutique/ui/components/button";
import {
	Card,
	CardContent,
	CardHeader,
	CardTitle,
} from "@jamcas-boutique/ui/components/card";
import { Skeleton } from "@jamcas-boutique/ui/components/skeleton";
import type { Route } from "next";
import Link from "next/link";
import { formatPoints } from "@/features/loyalty/format";
import { formatAppointmentDateTime } from "@/features/reservations/format";
import { RESERVATION_STATUS_LABELS } from "@/features/reservations/status";
import type { ReservationStatus } from "@/features/reservations/types";
import type { authClient } from "@/lib/auth-client";
import { formatKes } from "@/lib/money";

import {
	useAccountOverview,
	useDashboardLoyalty,
	useDashboardRecommendations,
	useDashboardReservations,
} from "./use-dashboard";

const ACTIVE_STATUSES = ["PENDING", "CONFIRMED", "READY"] as const;

function isActive(status: string): boolean {
	return (ACTIVE_STATUSES as readonly string[]).includes(status);
}

function statusLabel(status: string): string {
	return (
		RESERVATION_STATUS_LABELS[status as ReservationStatus] ??
		status.replaceAll("_", "-")
	);
}

function ErrorState({
	message,
	onRetry,
}: {
	message: string;
	onRetry: () => void;
}) {
	return (
		<div role="alert" className="space-y-2 text-sm">
			<p className="text-destructive">{message}</p>
			<button
				type="button"
				onClick={onRetry}
				className={buttonVariants({ variant: "outline", size: "sm" })}
			>
				Try again
			</button>
		</div>
	);
}

export default function Dashboard({
	session,
}: {
	session: typeof authClient.$Infer.Session;
}) {
	const account = useAccountOverview();
	const reservations = useDashboardReservations();
	const loyalty = useDashboardLoyalty();
	const recommendations = useDashboardRecommendations();

	const roles = account.data?.roles ?? [];
	const activeReservation = (reservations.data ?? []).find((reservation) =>
		isActive(reservation.status),
	);

	return (
		<div className="mx-auto w-full max-w-4xl space-y-6 px-4 py-8">
			<div className="space-y-1">
				<h1 className="text-2xl font-semibold sm:text-3xl">
					Welcome back, {session.user.name}
				</h1>
				<p className="text-muted-foreground text-sm">{session.user.email}</p>
			</div>

			<div className="grid gap-4 md:grid-cols-2">
				<Card>
					<CardHeader>
						<CardTitle>Next fitting</CardTitle>
					</CardHeader>
					<CardContent className="space-y-3">
						{reservations.isPending ? (
							<div role="status" aria-busy="true">
								<Skeleton className="h-20 w-full" />
							</div>
						) : reservations.isError ? (
							<ErrorState
								message={reservations.error.message}
								onRetry={() => reservations.refetch()}
							/>
						) : activeReservation ? (
							<div className="space-y-1 text-sm">
								<p className="font-medium">{activeReservation.reference}</p>
								<p className="text-muted-foreground">
									{formatAppointmentDateTime(
										activeReservation.appointment.startAt,
									)}{" "}
									· {activeReservation.branch.name}
								</p>
								<p>{statusLabel(activeReservation.status)}</p>
							</div>
						) : (
							<p className="text-muted-foreground text-sm">
								No upcoming fitting booked.
							</p>
						)}
						<div className="flex flex-wrap gap-2">
							<Link
								href="/account/reservations"
								className={buttonVariants({ variant: "outline", size: "sm" })}
							>
								My reservations
							</Link>
							<Link href="/" className={buttonVariants({ size: "sm" })}>
								Browse the catalogue
							</Link>
						</div>
					</CardContent>
				</Card>

				<Card>
					<CardHeader>
						<CardTitle>Your account</CardTitle>
					</CardHeader>
					<CardContent className="space-y-3 text-sm">
						{account.isPending ? (
							<div role="status" aria-busy="true">
								<Skeleton className="h-20 w-full" />
							</div>
						) : account.isError ? (
							<ErrorState
								message={account.error.message}
								onRetry={() => account.refetch()}
							/>
						) : (
							<>
								<p>
									<span className="text-muted-foreground">Email:</span>{" "}
									{session.user.email}
								</p>
								<p>
									<span className="text-muted-foreground">Phone:</span>{" "}
									{account.data.customerProfile?.phone ?? "Not saved yet"}
								</p>
								<div className="flex flex-wrap gap-1">
									{roles.length === 0 ? (
										<p className="text-muted-foreground">Customer account</p>
									) : (
										roles.map((role) => (
											<span
												key={`${role.role}-${role.branchId ?? "all"}`}
												className="border-border border px-2 py-1 text-xs"
											>
												{role.role}
												{role.branchName
													? ` · ${role.branchName}`
													: " · All branches"}
											</span>
										))
									)}
								</div>
							</>
						)}
					</CardContent>
				</Card>

				<Card>
					<CardHeader>
						<CardTitle>Loyalty points</CardTitle>
					</CardHeader>
					<CardContent className="space-y-3">
						{loyalty.isPending ? (
							<div role="status" aria-busy="true">
								<Skeleton className="h-20 w-full" />
							</div>
						) : loyalty.isError ? (
							<ErrorState
								message={loyalty.error.message}
								onRetry={() => loyalty.refetch()}
							/>
						) : (
							<>
								<p className="text-3xl font-semibold tabular-nums">
									{formatPoints(loyalty.data.pointsBalance)}
								</p>
								<p className="text-muted-foreground text-sm">
									{loyalty.data.rule
										? `Redeemable on purchases. Earn ${formatPoints(
												loyalty.data.rule.earnRatePointsPerHundred,
											)} point${
												loyalty.data.rule.earnRatePointsPerHundred === 1
													? ""
													: "s"
											} per KES 100 spent.`
										: "Loyalty rates are not configured yet."}
								</p>
							</>
						)}
						<Link
							href="/account/loyalty"
							className={buttonVariants({ variant: "outline", size: "sm" })}
						>
							View loyalty
						</Link>
					</CardContent>
				</Card>

				<Card>
					<CardHeader>
						<CardTitle>Recommended for you</CardTitle>
					</CardHeader>
					<CardContent className="space-y-3">
						{recommendations.isPending ? (
							<div role="status" aria-busy="true">
								<Skeleton className="h-20 w-full" />
							</div>
						) : recommendations.isError ? (
							<ErrorState
								message={recommendations.error.message}
								onRetry={() => recommendations.refetch()}
							/>
						) : recommendations.data.length === 0 ? (
							<p className="text-muted-foreground text-sm">
								Browse a few pieces and we will suggest styles that suit you.
							</p>
						) : (
							<ul className="space-y-3 text-sm">
								{recommendations.data.map((item) => (
									<li key={item.productId} className="space-y-1">
										<div className="flex flex-wrap items-baseline justify-between gap-2">
											<Link
												href={`/products/${item.styleNumber}` as Route}
												className="font-medium underline-offset-4 hover:underline"
											>
												{item.name}
											</Link>
											<span className="tabular-nums">
												{formatKes(item.priceMinor)}
											</span>
										</div>
										<p className="text-muted-foreground text-xs">
											{item.reason}
										</p>
									</li>
								))}
							</ul>
						)}
					</CardContent>
				</Card>
			</div>

			{roles.length > 0 && (
				<Card>
					<CardHeader>
						<CardTitle>Staff tools</CardTitle>
					</CardHeader>
					<CardContent className="grid gap-2 text-sm sm:grid-cols-3">
						{(
							[
								{ href: "/staff/inventory", label: "Inventory" },
								{ href: "/staff/transfers", label: "Transfers" },
								{ href: "/staff/reservations", label: "Reservations" },
								{ href: "/staff/sales", label: "Sales" },
							] as const
						).map((item) => (
							<Link
								key={item.href}
								href={item.href}
								className={buttonVariants({ variant: "outline" })}
							>
								{item.label}
							</Link>
						))}
					</CardContent>
				</Card>
			)}
		</div>
	);
}
