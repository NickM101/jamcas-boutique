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
	/** Internal stock location for the fitting; never shown to the customer. */
	branchId: string;
	variant: BookableVariant;
	/** Injectable clock so tests can pin date and past-slot behaviour. */
	now?: Date;
};

/**
 * Customer fitting booking form.
 *
 * Client-side checks are UX only: stock, capacity and slot validity are
 * all re-validated by `reservations.create` inside a transaction. The
 * branch behind `branchId` is an internal detail and is never named here.
 */
export function BookingForm({
	branchId,
	variant,
	now = new Date(),
}: BookingFormProps) {
	const [date, setDate] = useState(() => todayIsoDate(undefined, now));
	const [selectedStartAt, setSelectedStartAt] = useState<string>();
	const [quantityPreference, setQuantityPreference] = useState(1);
	const [priority, setPriority] = useState(false);
	const [formError, setFormError] = useState<string | null>(null);

	const availability = useAvailability(branchId, date);
	const createReservation = useCreateReservation();

	const quantity = capQuantity(quantityPreference, variant.available);
	const maxQuantity = Math.max(variant.available, 1);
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
					appointmentStartAt={created.appointment.startAt}
					timeZone={availability.data?.timezone}
					onBookAnother={resetForm}
				/>
			);
		}

		return (
			<BookingConfirmation
				reservation={created}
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
			setFormError("This size is out of stock right now.");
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
			className="flex min-h-full flex-col gap-4"
		>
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
				<div className="flex w-full items-center border">
					<Button
						type="button"
						variant="ghost"
						size="icon"
						className="h-11 flex-1"
						aria-label="Decrease quantity"
						disabled={quantity <= 1}
						onClick={() =>
							setQuantityPreference(
								capQuantity(quantity - 1, variant.available),
							)
						}
					>
						−
					</Button>
					<output
						id="fitting-quantity"
						aria-live="polite"
						className="flex h-11 min-w-8 flex-1 items-center justify-center border-x text-center text-sm"
					>
						{quantity}
					</output>
					<Button
						type="button"
						variant="ghost"
						size="icon"
						className="h-11 flex-1"
						aria-label="Increase quantity"
						disabled={quantity >= maxQuantity}
						onClick={() =>
							setQuantityPreference(
								capQuantity(quantity + 1, variant.available),
							)
						}
					>
						+
					</Button>
				</div>
				<p className="text-muted-foreground text-xs">
					{variant.available} available for{" "}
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

			{/* Pinned to the bottom of the drawer scroll area so the submit
			    action (and any validation error) stays reachable while the
			    date, slots and quantity scroll behind it. The negative
			    margins bleed the bar to the drawer padding edges. */}
			<div className="bg-background sticky bottom-0 -mx-4 mt-auto -mb-4 space-y-3 border-t px-4 pt-3 pb-4 sm:-mx-6 sm:-mb-6 sm:px-6">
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
			</div>
		</form>
	);
}
