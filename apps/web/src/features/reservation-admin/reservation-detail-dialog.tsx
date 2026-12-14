"use client";

import { Button } from "@jamcas-boutique/ui/components/button";
import { Label } from "@jamcas-boutique/ui/components/label";
import { Skeleton } from "@jamcas-boutique/ui/components/skeleton";
import { Textarea } from "@jamcas-boutique/ui/components/textarea";
import { useId, useState } from "react";

import { Dialog } from "@/app/staff/_components/dialog";
import { StaffErrorState } from "@/app/staff/_components/staff-error-state";
import { getErrorMessage, isForbidden } from "@/app/staff/_lib/errors";
import { formatDateTime, formatVariant } from "@/app/staff/_lib/format";
import { PriorityFeeBadge } from "@/components/priority-fee-badge";
import { formatKes } from "@/lib/money";

import { ReservationStatusBadge } from "./reservation-status-badge";
import {
	ITEM_STATUS_LABELS,
	RESERVATION_STATUS_LABELS,
	RESERVATION_STATUSES,
} from "./status";
import type { ReservationDetail, ReservationStatus } from "./types";
import {
	useCompleteReservation,
	useMarkNoShow,
	useMarkReady,
	useOverrideStatus,
	useReservationDetail,
} from "./use-reservations";

type SimpleAction = "ready" | "complete" | "noShow";

const ACTION_COPY: Record<
	SimpleAction,
	{ label: string; title: string; description: string; success: string }
> = {
	ready: {
		label: "Mark ready",
		title: "Mark ready?",
		description:
			"The garments for this fitting are prepared. The stock hold stays in place.",
		success: "Reservation marked ready.",
	},
	complete: {
		label: "Complete fitting",
		title: "Complete fitting?",
		description:
			"The fitting is done. There is no take-home hold, so the reserved stock is released.",
		success: "Reservation completed.",
	},
	noShow: {
		label: "No-show",
		title: "Mark no-show?",
		description:
			"The customer did not attend. The held stock is released and the appointment is closed.",
		success: "Reservation marked no-show.",
	},
};

/**
 * Actions that can succeed from the current status. The API still validates
 * every transition; this only avoids offering impossible ones.
 */
export function availableActions(
	status: ReservationStatus,
): Array<SimpleAction | "override"> {
	switch (status) {
		case "PENDING":
			return ["ready", "override"];
		case "CONFIRMED":
			return ["ready", "complete", "noShow", "override"];
		case "READY":
			return ["complete", "noShow", "override"];
		default:
			return ["override"];
	}
}

type OverrideErrors = {
	status?: string;
	reason?: string;
};

type ReservationDetailDialogProps = {
	reservationId: string | null;
	onClose: () => void;
};

function DetailSkeleton() {
	return (
		<div className="space-y-2">
			<Skeleton className="h-11 w-full" />
			<Skeleton className="h-32 w-full" />
			<Skeleton className="h-11 w-full" />
		</div>
	);
}

function ReservationSummary({ detail }: { detail: ReservationDetail }) {
	return (
		<dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
			<div>
				<dt className="text-muted-foreground text-xs">Customer</dt>
				<dd>{detail.customerProfile.fullName ?? "Unnamed customer"}</dd>
				{detail.customerProfile.phone ? (
					<dd className="text-muted-foreground text-xs">
						{detail.customerProfile.phone}
					</dd>
				) : null}
			</div>
			<div>
				<dt className="text-muted-foreground text-xs">Branch</dt>
				<dd>{detail.branch.name}</dd>
			</div>
			<div>
				<dt className="text-muted-foreground text-xs">Appointment</dt>
				<dd>
					{formatDateTime(detail.appointment.startAt)} –{" "}
					{formatDateTime(detail.appointment.endAt)}
				</dd>
			</div>
			<div>
				<dt className="text-muted-foreground text-xs">Hold expiry</dt>
				<dd>
					{detail.expiresAt
						? formatDateTime(detail.expiresAt)
						: "No hold expiry"}
				</dd>
			</div>
			{detail.priorityFeeStatus !== "NONE" ? (
				<div>
					<dt className="text-muted-foreground text-xs">Priority fitting</dt>
					<dd className="flex flex-wrap items-center gap-2">
						<span>{formatKes(detail.priorityFeeMinor)}</span>
						<PriorityFeeBadge status={detail.priorityFeeStatus} />
					</dd>
				</div>
			) : null}
		</dl>
	);
}

function ItemsSection({ detail }: { detail: ReservationDetail }) {
	return (
		<section className="space-y-2" aria-labelledby="reservation-items-heading">
			<h3 id="reservation-items-heading" className="text-base font-semibold">
				Items and allocations
			</h3>
			<ul className="space-y-2">
				{detail.items.map((item) => (
					<li key={item.id} className="space-y-1 border p-3 text-sm">
						<div className="flex flex-wrap items-baseline justify-between gap-2">
							<span className="font-medium">{item.productName}</span>
							<span className="tabular-nums">×{item.quantity}</span>
						</div>
						<p className="text-muted-foreground text-xs">
							{item.sku} · {formatVariant(item.size, item.colour)} ·{" "}
							{item.styleNumber}
						</p>
						<p className="text-xs">
							<span className="text-muted-foreground">Allocation: </span>
							{ITEM_STATUS_LABELS[item.status]}
						</p>
					</li>
				))}
				{detail.items.length === 0 ? (
					<li className="text-muted-foreground border p-3 text-sm">
						No items on this reservation.
					</li>
				) : null}
			</ul>
		</section>
	);
}

function AllocationsSection({ detail }: { detail: ReservationDetail }) {
	return (
		<section
			className="space-y-2"
			aria-labelledby="reservation-allocations-heading"
		>
			<h3
				id="reservation-allocations-heading"
				className="text-base font-semibold"
			>
				Stock allocations
			</h3>
			{detail.allocations.length === 0 ? (
				<p className="text-muted-foreground border p-3 text-sm">
					No stock allocations on this reservation.
				</p>
			) : (
				<div className="overflow-x-auto border">
					<table className="w-full text-sm">
						<thead>
							<tr className="border-b text-left">
								<th scope="col" className="p-2 font-medium">
									Branch
								</th>
								<th scope="col" className="p-2 font-medium">
									SKU
								</th>
								<th scope="col" className="p-2 font-medium">
									Variant
								</th>
								<th scope="col" className="p-2 font-medium">
									Units
								</th>
								<th scope="col" className="p-2 text-right font-medium">
									Qty
								</th>
								<th scope="col" className="p-2 font-medium">
									Released
								</th>
							</tr>
						</thead>
						<tbody>
							{detail.allocations.map((allocation) => (
								<tr key={allocation.id} className="border-b last:border-0">
									<td className="p-2">{allocation.branchName}</td>
									<td className="p-2">{allocation.sku}</td>
									<td className="p-2">
										{formatVariant(allocation.size, allocation.colour)}
									</td>
									<td className="p-2 font-mono text-xs">
										{allocation.units.length === 0
											? "—"
											: allocation.units
													.map(
														(unit) =>
															`${unit.serial}${unit.releasedAt ? " (released)" : ""}`,
													)
													.join(", ")}
									</td>
									<td className="p-2 text-right tabular-nums">
										{allocation.quantity}
									</td>
									<td className="p-2">
										{allocation.releasedAt
											? formatDateTime(allocation.releasedAt)
											: "Held"}
									</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>
			)}
		</section>
	);
}

function HistorySection({ detail }: { detail: ReservationDetail }) {
	return (
		<section
			className="space-y-2"
			aria-labelledby="reservation-history-heading"
		>
			<h3 id="reservation-history-heading" className="text-base font-semibold">
				Status history
			</h3>
			<ol className="space-y-3">
				{detail.history.map((entry) => (
					<li key={entry.id} className="border-l-2 pl-3">
						<p className="text-sm font-medium">
							{entry.fromStatus
								? RESERVATION_STATUS_LABELS[entry.fromStatus]
								: "Created"}{" "}
							→ {RESERVATION_STATUS_LABELS[entry.toStatus]}
						</p>
						<p className="text-muted-foreground text-xs">
							{formatDateTime(entry.createdAt)} ·{" "}
							{entry.actorUserId ? (
								<span title={entry.actorUserId}>Staff</span>
							) : (
								"System"
							)}
						</p>
						{entry.reason ? <p className="text-sm">{entry.reason}</p> : null}
					</li>
				))}
				{detail.history.length === 0 ? (
					<li className="text-muted-foreground text-sm">
						No status changes recorded.
					</li>
				) : null}
			</ol>
		</section>
	);
}

export function ReservationDetailDialog({
	reservationId,
	onClose,
}: ReservationDetailDialogProps) {
	const detailQuery = useReservationDetail(reservationId);
	const markReady = useMarkReady();
	const complete = useCompleteReservation();
	const noShow = useMarkNoShow();
	const override = useOverrideStatus();

	const [confirmAction, setConfirmAction] = useState<SimpleAction | null>(null);
	const [overrideOpen, setOverrideOpen] = useState(false);
	const [overrideStatus, setOverrideStatus] = useState<ReservationStatus | "">(
		"",
	);
	const [overrideReason, setOverrideReason] = useState("");
	const [overrideErrors, setOverrideErrors] = useState<OverrideErrors>({});
	const [notice, setNotice] = useState<string | null>(null);

	const statusId = useId();
	const reasonId = useId();

	const detail = detailQuery.data;
	const actionError =
		markReady.error ?? complete.error ?? noShow.error ?? override.error;
	const actionPending =
		markReady.isPending ||
		complete.isPending ||
		noShow.isPending ||
		override.isPending;

	function resetActions() {
		markReady.reset();
		complete.reset();
		noShow.reset();
		override.reset();
		setNotice(null);
	}

	function startAction(action: SimpleAction) {
		resetActions();
		setOverrideOpen(false);
		setConfirmAction(action);
	}

	function startOverride() {
		resetActions();
		setConfirmAction(null);
		setOverrideStatus("");
		setOverrideReason("");
		setOverrideErrors({});
		setOverrideOpen(true);
	}

	function runAction(action: SimpleAction) {
		if (!detail) {
			return;
		}
		const mutation =
			action === "ready"
				? markReady
				: action === "complete"
					? complete
					: noShow;
		mutation.mutate(
			{ reservationId: detail.id },
			{
				onSuccess: () => {
					setConfirmAction(null);
					setNotice(ACTION_COPY[action].success);
				},
			},
		);
	}

	function submitOverride(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (!detail) {
			return;
		}

		const nextErrors: OverrideErrors = {};
		if (!overrideStatus) {
			nextErrors.status = "Choose a status.";
		} else if (overrideStatus === detail.status) {
			nextErrors.status = "Choose a status different from the current one.";
		}
		if (!overrideReason.trim()) {
			nextErrors.reason = "Enter a reason for the override.";
		}

		setOverrideErrors(nextErrors);
		if (Object.keys(nextErrors).length > 0) {
			return;
		}
		if (!overrideStatus) {
			return;
		}

		override.mutate(
			{
				reservationId: detail.id,
				status: overrideStatus,
				reason: overrideReason.trim(),
			},
			{
				onSuccess: () => {
					setOverrideOpen(false);
					setOverrideReason("");
					setOverrideStatus("");
					setNotice("Reservation status overridden.");
				},
			},
		);
	}

	const actions = detail ? availableActions(detail.status) : [];
	const confirmCopy = confirmAction ? ACTION_COPY[confirmAction] : null;

	return (
		<Dialog
			open={reservationId !== null}
			title={detail ? `Reservation ${detail.reference}` : "Reservation details"}
			description={detail ? detail.branch.name : undefined}
			onClose={onClose}
			closeDisabled={actionPending}
			footer={
				<Button
					type="button"
					variant="outline"
					className="min-h-11"
					onClick={onClose}
					disabled={actionPending}
				>
					Close
				</Button>
			}
		>
			{detailQuery.isPending ? (
				<DetailSkeleton />
			) : detailQuery.error ? (
				<StaffErrorState
					error={detailQuery.error}
					title={
						isForbidden(detailQuery.error)
							? undefined
							: "Could not load reservation"
					}
					onRetry={
						isForbidden(detailQuery.error)
							? undefined
							: () => detailQuery.refetch()
					}
				/>
			) : detail ? (
				<div className="space-y-6">
					<div className="flex flex-wrap items-center gap-2">
						<ReservationStatusBadge status={detail.status} />
						<span className="text-muted-foreground text-xs">
							Updated {formatDateTime(detail.updatedAt)}
						</span>
					</div>

					<ReservationSummary detail={detail} />

					{detail.notes ? (
						<section className="space-y-1" aria-labelledby="notes-heading">
							<h3 id="notes-heading" className="text-base font-semibold">
								Notes
							</h3>
							<p className="text-sm">{detail.notes}</p>
						</section>
					) : null}

					<ItemsSection detail={detail} />
					<AllocationsSection detail={detail} />
					<HistorySection detail={detail} />

					<section className="space-y-3" aria-labelledby="actions-heading">
						<h3 id="actions-heading" className="text-base font-semibold">
							Actions
						</h3>

						{notice ? (
							<p role="status" className="bg-muted/50 border p-3 text-sm">
								{notice}
							</p>
						) : null}

						{actionError ? (
							<div role="alert" className="space-y-1">
								<p className="border-destructive/40 bg-destructive/5 text-destructive border p-3 text-sm">
									{getErrorMessage(actionError)}
								</p>
								{isForbidden(actionError) ? (
									<p className="text-muted-foreground text-xs">
										Your account does not have the required role at this branch.
										A manager or owner can perform this action.
									</p>
								) : null}
							</div>
						) : null}

						<div className="flex flex-wrap gap-2">
							{actions.map((action) =>
								action === "override" ? (
									<Button
										key={action}
										type="button"
										variant="outline"
										className="min-h-11"
										onClick={startOverride}
										disabled={actionPending}
									>
										Override status
									</Button>
								) : (
									<Button
										key={action}
										type="button"
										variant={action === "noShow" ? "destructive" : "default"}
										className="min-h-11"
										onClick={() => startAction(action)}
										disabled={actionPending}
									>
										{ACTION_COPY[action].label}
									</Button>
								),
							)}
						</div>

						{confirmCopy ? (
							<fieldset className="space-y-3 border p-3">
								<legend className="text-sm font-medium">
									{confirmCopy.title}
								</legend>
								<p className="text-muted-foreground text-sm">
									{confirmCopy.description}
								</p>
								<div className="flex flex-wrap gap-2">
									<Button
										type="button"
										variant={
											confirmAction === "noShow" ? "destructive" : "default"
										}
										className="min-h-11"
										onClick={() => confirmAction && runAction(confirmAction)}
										disabled={actionPending}
									>
										{actionPending ? "Saving…" : confirmCopy.label}
									</Button>
									<Button
										type="button"
										variant="outline"
										className="min-h-11"
										onClick={() => setConfirmAction(null)}
										disabled={actionPending}
									>
										Cancel
									</Button>
								</div>
							</fieldset>
						) : null}

						{overrideOpen ? (
							<form
								onSubmit={submitOverride}
								aria-label="Override status"
								className="space-y-4 border p-3"
								noValidate
							>
								<p className="text-sm font-medium">Override status</p>
								<p className="text-muted-foreground text-sm">
									Managers and owners can force a status change. The reason is
									stored in the append-only history.
								</p>

								<div className="space-y-2">
									<Label htmlFor={statusId} className="text-sm">
										New status
									</Label>
									<select
										id={statusId}
										value={overrideStatus}
										onChange={(event) =>
											setOverrideStatus(
												event.target.value as ReservationStatus | "",
											)
										}
										aria-invalid={Boolean(overrideErrors.status)}
										aria-describedby={
											overrideErrors.status ? `${statusId}-error` : undefined
										}
										className="border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 h-11 w-full border px-3 text-sm outline-none focus-visible:ring-1"
									>
										<option value="">Select a status…</option>
										{RESERVATION_STATUSES.filter(
											(status) => status !== detail.status,
										).map((status) => (
											<option key={status} value={status}>
												{RESERVATION_STATUS_LABELS[status]}
											</option>
										))}
									</select>
									{overrideErrors.status ? (
										<p
											id={`${statusId}-error`}
											className="text-destructive text-xs"
										>
											{overrideErrors.status}
										</p>
									) : null}
								</div>

								<div className="space-y-2">
									<Label htmlFor={reasonId} className="text-sm">
										Reason
									</Label>
									<Textarea
										id={reasonId}
										value={overrideReason}
										onChange={(event) => setOverrideReason(event.target.value)}
										maxLength={500}
										aria-invalid={Boolean(overrideErrors.reason)}
										aria-describedby={
											overrideErrors.reason ? `${reasonId}-error` : undefined
										}
										className="min-h-20"
										placeholder="Why is this reservation being overridden?"
									/>
									{overrideErrors.reason ? (
										<p
											id={`${reasonId}-error`}
											className="text-destructive text-xs"
										>
											{overrideErrors.reason}
										</p>
									) : null}
								</div>

								<div className="flex flex-wrap gap-2">
									<Button
										type="submit"
										className="min-h-11"
										disabled={actionPending}
									>
										{override.isPending ? "Saving…" : "Apply override"}
									</Button>
									<Button
										type="button"
										variant="outline"
										className="min-h-11"
										onClick={() => setOverrideOpen(false)}
										disabled={actionPending}
									>
										Cancel
									</Button>
								</div>
							</form>
						) : null}
					</section>
				</div>
			) : null}
		</Dialog>
	);
}
