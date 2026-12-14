import { Skeleton } from "@jamcas-boutique/ui/components/skeleton";
import { cn } from "@jamcas-boutique/ui/lib/utils";

import { formatSlotTime, slotKey } from "./format";
import type { ReservationAvailability } from "./types";

type SlotPickerProps = {
	availability: ReservationAvailability | undefined;
	isLoading?: boolean;
	selectedStartAt: string | undefined;
	onSelect: (startAt: string) => void;
	/** Injectable clock so tests can pin past/full slot behaviour. */
	now?: Date;
};

/**
 * Fitting-slot radio group. Full and past slots are disabled and labelled in
 * text, never hidden, so the customer understands why a time is unavailable.
 */
export function SlotPicker({
	availability,
	isLoading = false,
	selectedStartAt,
	onSelect,
	now = new Date(),
}: SlotPickerProps) {
	if (isLoading) {
		return (
			<div className="space-y-2" role="status" aria-busy="true">
				<span className="sr-only">Loading fitting times</span>
				<Skeleton className="h-11 w-full" />
				<Skeleton className="h-11 w-full" />
			</div>
		);
	}

	if (!availability) {
		return (
			<p className="text-muted-foreground text-sm">
				Choose a date to see fitting times.
			</p>
		);
	}

	if (availability.closed) {
		return (
			<p className="text-muted-foreground text-sm">
				The branch is closed on this date. Choose another day.
			</p>
		);
	}

	if (availability.slots.length === 0) {
		return (
			<p className="text-muted-foreground text-sm">
				No fitting times are left on this date. Choose another day.
			</p>
		);
	}

	const nowMs = now.getTime();
	const hasDisabledSlots = availability.slots.some(
		(slot) => slot.remaining <= 0 || new Date(slot.startAt).getTime() <= nowMs,
	);

	return (
		<fieldset className="space-y-2">
			<legend className="text-sm font-medium">Fitting time</legend>
			<div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
				{availability.slots.map((slot) => {
					const key = slotKey(slot.startAt);
					const past = new Date(slot.startAt).getTime() <= nowMs;
					const full = slot.remaining <= 0;
					const disabled = past || full;
					const selected = key === selectedStartAt;

					return (
						<label
							key={key}
							className={cn(
								"border-border flex min-h-11 cursor-pointer flex-col items-center justify-center gap-0.5 border px-2 py-2 text-center text-sm transition-colors",
								"has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-2 has-[:focus-visible]:outline-none",
								!disabled && "hover:bg-muted",
								disabled && "cursor-not-allowed opacity-60",
								selected &&
									"border-primary bg-primary text-primary-foreground hover:bg-primary",
							)}
						>
							<input
								type="radio"
								name="fitting-slot"
								value={key}
								checked={selected}
								disabled={disabled}
								onChange={() => onSelect(key)}
								className="sr-only"
							/>
							<span className="font-medium">
								{formatSlotTime(slot.startAt, availability.timezone)}
							</span>
							<span className="text-[11px]">
								{past ? "Past" : full ? "Full" : `${slot.remaining} left`}
							</span>
						</label>
					);
				})}
			</div>
			{hasDisabledSlots ? (
				<p className="text-muted-foreground text-xs">
					Full or past times can’t be selected. Pick another time or date.
				</p>
			) : null}
			<p className="text-muted-foreground text-xs">
				Each fitting lasts one slot. Times are shown in{" "}
				{availability.timezone.replace("_", " ")}.
			</p>
		</fieldset>
	);
}
