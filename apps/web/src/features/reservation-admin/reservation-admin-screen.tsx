"use client";

import { Input } from "@jamcas-boutique/ui/components/input";
import { Label } from "@jamcas-boutique/ui/components/label";
import { Skeleton } from "@jamcas-boutique/ui/components/skeleton";
import { useMemo, useState } from "react";

import { StaffErrorState } from "@/app/staff/_components/staff-error-state";
import { isForbidden } from "@/app/staff/_lib/errors";

import { filterReservationsByDate } from "./filter";
import { ReservationDetailDialog } from "./reservation-detail-dialog";
import { ReservationList } from "./reservation-list";
import { RESERVATION_STATUS_LABELS, RESERVATION_STATUSES } from "./status";
import type { ReservationStatus } from "./types";
import { useBranches, useReservations } from "./use-reservations";

const SELECT_CLASS =
	"border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 h-11 w-full border px-3 text-sm outline-none focus-visible:ring-1";

export function ReservationAdminScreen() {
	const branches = useBranches();
	const [branchId, setBranchId] = useState<string | null>(null);
	const [status, setStatus] = useState<ReservationStatus | "ALL">("ALL");
	const [date, setDate] = useState("");
	const [selectedId, setSelectedId] = useState<string | null>(null);

	const reservations = useReservations({ branchId, status });
	const rows = useMemo(
		() => filterReservationsByDate(reservations.data ?? [], date),
		[reservations.data, date],
	);

	return (
		<div className="space-y-6">
			<div>
				<h1 className="text-2xl font-semibold">Reservations</h1>
				<p className="text-muted-foreground text-sm">
					Fitting appointments and held stock. Prepare garments, close
					appointments, or override a status with an audited reason.
				</p>
			</div>

			<section
				className="grid grid-cols-1 gap-4 sm:grid-cols-3"
				aria-label="Reservation filters"
			>
				<div className="space-y-2">
					<Label htmlFor="reservation-branch-filter" className="text-sm">
						Branch
					</Label>
					<select
						id="reservation-branch-filter"
						value={branchId ?? "ALL"}
						onChange={(event) =>
							setBranchId(
								event.target.value === "ALL" ? null : event.target.value,
							)
						}
						className={SELECT_CLASS}
					>
						<option value="ALL">All branches</option>
						{(branches.data ?? []).map((branch) => (
							<option key={branch.id} value={branch.id}>
								{branch.name}
							</option>
						))}
					</select>
				</div>

				<div className="space-y-2">
					<Label htmlFor="reservation-status-filter" className="text-sm">
						Status
					</Label>
					<select
						id="reservation-status-filter"
						value={status}
						onChange={(event) =>
							setStatus(event.target.value as ReservationStatus | "ALL")
						}
						className={SELECT_CLASS}
					>
						<option value="ALL">All statuses</option>
						{RESERVATION_STATUSES.map((value) => (
							<option key={value} value={value}>
								{RESERVATION_STATUS_LABELS[value]}
							</option>
						))}
					</select>
				</div>

				<div className="space-y-2">
					<Label htmlFor="reservation-date-filter" className="text-sm">
						Appointment date
					</Label>
					<Input
						id="reservation-date-filter"
						type="date"
						value={date}
						onChange={(event) => setDate(event.target.value)}
						className="h-11"
					/>
					{date ? (
						<button
							type="button"
							className="text-muted-foreground min-h-11 text-xs underline underline-offset-4"
							onClick={() => setDate("")}
						>
							Clear date
						</button>
					) : null}
				</div>
			</section>

			{branches.error ? (
				<StaffErrorState
					error={branches.error}
					title="Could not load branches"
					onRetry={() => branches.refetch()}
				/>
			) : null}

			{reservations.isPending ? (
				<div className="space-y-2">
					<Skeleton className="h-36 w-full" />
					<Skeleton className="h-36 w-full" />
				</div>
			) : reservations.error ? (
				<StaffErrorState
					error={reservations.error}
					title={
						isForbidden(reservations.error)
							? undefined
							: "Could not load reservations"
					}
					onRetry={
						isForbidden(reservations.error)
							? undefined
							: () => reservations.refetch()
					}
				/>
			) : (
				<>
					<p className="text-muted-foreground text-xs">
						{`${rows.length} of ${reservations.data?.length ?? 0} loaded reservations`}
					</p>
					<ReservationList
						reservations={rows}
						onSelect={(r) => setSelectedId(r.id)}
					/>
				</>
			)}

			<ReservationDetailDialog
				key={selectedId ?? "closed"}
				reservationId={selectedId}
				onClose={() => setSelectedId(null)}
			/>
		</div>
	);
}
