"use client";

import { Button } from "@jamcas-boutique/ui/components/button";
import { Checkbox } from "@jamcas-boutique/ui/components/checkbox";
import { Input } from "@jamcas-boutique/ui/components/input";
import { Label } from "@jamcas-boutique/ui/components/label";
import { useState } from "react";

import { formatKes } from "@/lib/money";

import { BookingConfirmation } from "./booking-confirmation";
import { getErrorMessage } from "./errors";
import { capQuantity, formatVariant, slotKey, todayIsoDate } from "./format";
import { PriorityPaymentPanel } from "./priority-payment-panel";
import { SlotPicker } from "./slot-picker";
import type { BookableVariant } from "./types";
import { useAvailability, useCreateReservation } from "./use-reservations";

type BookingFormProps = {
	branchId: string;
	branchName: string;
	variant: BookableVariant;
	/** Injectable clock so tests can pin date and past-slot behaviour. */
	now?: Date;
};

/**
 * Customer fitting booking form.
 *
 * Client-side checks are UX only: stock, capacity, slot validity and branch
 * scope are all re-validated by `reservations.create` inside a transaction.
 */
export function BookingForm({
	branchId,
	branchName,
	variant,
	now = new Date(),
}: BookingFormProps) {
	const [date, setDate] = useState(() => todayIsoDate(undefined, now));
	const [selectedStartAt, setSelectedStartAt] = useState<string>();
	const [rawQuantity, setRawQuantity] = useState("1");
	const [priority, setPriority] = useState(false);
	const [formError, setFormError] = useState<string | null>(null);

	const availability = useAvailability(branchId, date);
	const createReservation = useCreateReservation();

	const quantity = capQuantity(Number(rawQuantity), variant.available);
	const priorityFeeMinor = availability.data?.priorityFeeMinor ?? 0;
	const priorityOffered = priorityFeeMinor > 0;
	const selectedSlot = availability.data?.slots.find(
		(slot) => slotKey(slot.startAt) === selectedStartAt && slot.remaining > 0,
	);

	const created = createReservation.data;

	if (created) {
		const resetForm = () => {
			createReservation.reset();
			setSelectedStartAt(undefined);
			setFormError(null);
		};

		if (created.priorityInstructions) {
			return (
				<PriorityPaymentPanel
					instructions={created.priorityInstructions}
					branchName={branchName}
					appointmentStartAt={created.appointment.startAt}
					timeZone={availability.data?.timezone}
					onBookAnother={resetForm}
				/>
			);
		}

		return (
			<BookingConfirmation
				reservation={created}
				branchName={branchName}
				timeZone={availability.data?.timezone}
				onBookAnother={resetForm}
			/>
		);
	}

	function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();

		if (!date) {
			setFormError("Choose a fitting date.");
			return;
		}
		if (!selectedSlot) {
			setFormError("Choose an available fitting time.");
			return;
		}
		if (variant.available < 1) {
			setFormError("This size is out of stock at the selected branch.");
			return;
		}

		setFormError(null);
		createReservation.mutate({
			branchId,
			startAt: new Date(selectedSlot.startAt).toISOString(),
			items: [{ variantId: variant.id, quantity }],
			...(priorityOffered && priority ? { priority: true } : {}),
		});
	}

	return (
		<form
			onSubmit={handleSubmit}
			aria-label="Reserve for fitting"
			className="space-y-4"
		>
			<div className="space-y-1">
				<h2 className="text-base font-semibold">Reserve for fitting</h2>
				<p className="text-muted-foreground text-xs">
					At {branchName}. Choose a date, time and quantity.
				</p>
			</div>

			<div className="space-y-2">
				<Label htmlFor="fitting-date">Fitting date</Label>
				<Input
					id="fitting-date"
					type="date"
					min={todayIsoDate(undefined, now)}
					value={date}
					onChange={(event) => {
						setDate(event.target.value);
						setSelectedStartAt(undefined);
					}}
					className="h-11"
				/>
			</div>

			{availability.isPending ? (
				<SlotPicker
					availability={undefined}
					isLoading
					selectedStartAt={selectedStartAt}
					onSelect={setSelectedStartAt}
					now={now}
				/>
			) : availability.error ? (
				<div
					role="alert"
					className="border-destructive/40 bg-destructive/5 space-y-2 border p-3 text-sm"
				>
					<p>{getErrorMessage(availability.error)}</p>
					<Button
						type="button"
						variant="outline"
						className="min-h-11"
						onClick={() => availability.refetch()}
					>
						Try again
					</Button>
				</div>
			) : (
				<SlotPicker
					availability={availability.data}
					selectedStartAt={selectedStartAt}
					onSelect={setSelectedStartAt}
					now={now}
				/>
			)}

			<div className="space-y-2">
				<Label htmlFor="fitting-quantity">Quantity</Label>
				<Input
					id="fitting-quantity"
					type="number"
					inputMode="numeric"
					min={1}
					max={Math.max(variant.available, 1)}
					value={quantity}
					onChange={(event) => setRawQuantity(event.target.value)}
					className="h-11 max-w-24"
				/>
				<p className="text-muted-foreground text-xs">
					{variant.available} available at {branchName} for{" "}
					{formatVariant(variant.size, variant.colour)}.
				</p>
			</div>

			{priorityOffered ? (
				<div className="space-y-2 border p-3">
					<div className="flex items-start gap-2">
						<Checkbox
							id="priority-fitting"
							checked={priority}
							onCheckedChange={(checked) => setPriority(checked === true)}
						/>
						<Label htmlFor="priority-fitting" className="text-sm">
							Priority fitting ({formatKes(priorityFeeMinor)})
						</Label>
					</div>
					<p className="text-muted-foreground text-xs">
						Guarantees a slot even when the fitting is full. The fee is credited
						toward a purchase, and refunded if you cancel at least 24 hours
						ahead.
					</p>
				</div>
			) : null}

			{formError ? (
				<p role="alert" className="text-destructive text-sm">
					{formError}
				</p>
			) : null}

			{createReservation.error ? (
				<p role="alert" className="text-destructive text-sm">
					{getErrorMessage(createReservation.error)}
				</p>
			) : null}

			<Button
				type="submit"
				size="lg"
				className="min-h-11 w-full"
				disabled={createReservation.isPending}
			>
				{createReservation.isPending ? "Reserving…" : "Reserve fitting"}
			</Button>
			<p className="text-muted-foreground text-xs">
				Reservations are free. We hold the items for you until your fitting.
				{priorityOffered
					? " Priority fitting is optional and paid after booking."
					: ""}
			</p>
		</form>
	);
}
