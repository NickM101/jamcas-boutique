"use client";

import { Button } from "@jamcas-boutique/ui/components/button";
import { Checkbox } from "@jamcas-boutique/ui/components/checkbox";
import { Input } from "@jamcas-boutique/ui/components/input";
import { Label } from "@jamcas-boutique/ui/components/label";
import { Skeleton } from "@jamcas-boutique/ui/components/skeleton";
import { useState } from "react";

import { StaffErrorState } from "@/app/staff/_components/staff-error-state";
import { getErrorMessage } from "@/app/staff/_lib/errors";

import { FieldError } from "./admin-ui";
import { toTimeInput, WEEKDAY_LABELS } from "./format";
import type { BranchSettingsView } from "./types";
import { useBranchSettings, useUpdateBranchSettings } from "./use-admin-ops";

type Draft = {
	timezone: string;
	openingTime: string;
	closingTime: string;
	closedWeekdays: number[];
	appointmentSlotMinutes: string;
	fittingCapacity: string;
	holdGraceMinutes: string;
	pendingExpiryHours: string;
	requiresReservationConfirmation: boolean;
	maxDiscountPercent: string;
	onlineSaleHoldMinutes: string;
};

export type BranchSettingsPayload = {
	timezone: string;
	openingTime: string;
	closingTime: string;
	closedWeekdays: number[];
	appointmentSlotMinutes: number;
	fittingCapacity: number;
	holdGraceMinutes: number;
	pendingExpiryHours: number;
	requiresReservationConfirmation: boolean;
	maxDiscountPercent: number;
	onlineSaleHoldMinutes: number;
};

export type BranchSettingsErrors = Partial<Record<keyof Draft, string>>;

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

function draftFrom(settings: BranchSettingsView): Draft {
	return {
		timezone: settings.timezone,
		openingTime: toTimeInput(settings.openingTime),
		closingTime: toTimeInput(settings.closingTime),
		closedWeekdays: [...settings.closedWeekdays],
		appointmentSlotMinutes: String(settings.appointmentSlotMinutes),
		fittingCapacity: String(settings.fittingCapacity),
		holdGraceMinutes: String(settings.holdGraceMinutes),
		pendingExpiryHours: String(settings.pendingExpiryHours),
		requiresReservationConfirmation: settings.requiresReservationConfirmation,
		maxDiscountPercent: String(settings.maxDiscountPercent),
		onlineSaleHoldMinutes: String(settings.onlineSaleHoldMinutes),
	};
}

function parseInteger(
	value: string,
	minimum: number,
	maximum: number,
	label: string,
): { value: number } | { error: string } {
	const trimmed = value.trim();
	const parsed = Number(trimmed);
	if (trimmed === "" || !Number.isInteger(parsed)) {
		return { error: `${label} must be a whole number.` };
	}
	if (parsed < minimum || parsed > maximum) {
		return { error: `${label} must be between ${minimum} and ${maximum}.` };
	}
	return { value: parsed };
}

/**
 * Client-side validation mirrors the API's zod schema and the database
 * checks so obvious mistakes never leave the browser. The API stays
 * authoritative for everything else.
 */
export function validateBranchSettings(draft: Draft): {
	errors: BranchSettingsErrors;
	payload: BranchSettingsPayload | null;
} {
	const errors: BranchSettingsErrors = {};

	const timezone = draft.timezone.trim();
	if (timezone === "") {
		errors.timezone = "Timezone is required.";
	} else if (timezone.length > 80) {
		errors.timezone = "Timezone must be 80 characters or fewer.";
	}

	if (!TIME_PATTERN.test(draft.openingTime)) {
		errors.openingTime = "Use HH:MM.";
	}
	if (!TIME_PATTERN.test(draft.closingTime)) {
		errors.closingTime = "Use HH:MM.";
	} else if (
		TIME_PATTERN.test(draft.openingTime) &&
		draft.openingTime >= draft.closingTime
	) {
		errors.closingTime = "Closing time must be after opening time.";
	}

	const slot = parseInteger(
		draft.appointmentSlotMinutes,
		1,
		240,
		"Appointment slot",
	);
	const capacity = parseInteger(
		draft.fittingCapacity,
		1,
		100,
		"Fitting capacity",
	);
	const grace = parseInteger(draft.holdGraceMinutes, 0, 1440, "Hold grace");
	const expiry = parseInteger(
		draft.pendingExpiryHours,
		1,
		720,
		"Pending expiry",
	);
	const discount = parseInteger(
		draft.maxDiscountPercent,
		0,
		100,
		"Discount ceiling",
	);
	const onlineHold = parseInteger(
		draft.onlineSaleHoldMinutes,
		1,
		1440,
		"Online hold",
	);

	if ("error" in slot) errors.appointmentSlotMinutes = slot.error;
	if ("error" in capacity) errors.fittingCapacity = capacity.error;
	if ("error" in grace) errors.holdGraceMinutes = grace.error;
	if ("error" in expiry) errors.pendingExpiryHours = expiry.error;
	if ("error" in discount) errors.maxDiscountPercent = discount.error;
	if ("error" in onlineHold) errors.onlineSaleHoldMinutes = onlineHold.error;

	if (
		Object.keys(errors).length > 0 ||
		"error" in slot ||
		"error" in capacity ||
		"error" in grace ||
		"error" in expiry ||
		"error" in discount ||
		"error" in onlineHold
	) {
		return { errors, payload: null };
	}

	return {
		errors,
		payload: {
			timezone,
			openingTime: draft.openingTime,
			closingTime: draft.closingTime,
			closedWeekdays: [...draft.closedWeekdays].sort((a, b) => a - b),
			appointmentSlotMinutes: slot.value,
			fittingCapacity: capacity.value,
			holdGraceMinutes: grace.value,
			pendingExpiryHours: expiry.value,
			requiresReservationConfirmation: draft.requiresReservationConfirmation,
			maxDiscountPercent: discount.value,
			onlineSaleHoldMinutes: onlineHold.value,
		},
	};
}

type BranchSettingsFormProps = {
	branchId: string;
	canEdit: boolean;
};

/** Loads and edits one branch's operational settings. */
export function BranchSettingsForm({
	branchId,
	canEdit,
}: BranchSettingsFormProps) {
	const settings = useBranchSettings(branchId);

	if (settings.isPending) {
		return <Skeleton className="h-40 w-full" />;
	}
	if (settings.error) {
		return (
			<StaffErrorState
				error={settings.error}
				title="Could not load branch settings"
				onRetry={() => settings.refetch()}
			/>
		);
	}
	if (!settings.data) {
		return (
			<p className="text-muted-foreground text-sm">
				No settings are configured for this branch.
			</p>
		);
	}

	return (
		<SettingsFields
			branchId={branchId}
			canEdit={canEdit}
			settings={settings.data}
		/>
	);
}

function SettingsFields({
	branchId,
	canEdit,
	settings,
}: {
	branchId: string;
	canEdit: boolean;
	settings: BranchSettingsView;
}) {
	const updateSettings = useUpdateBranchSettings();
	const [draft, setDraft] = useState<Draft>(() => draftFrom(settings));
	const [saved, setSaved] = useState(false);

	const { errors, payload } = validateBranchSettings(draft);
	const hasErrors = Object.keys(errors).length > 0;
	const canSave = canEdit && !hasErrors && !updateSettings.isPending;

	function update<K extends keyof Draft>(key: K, value: Draft[K]) {
		setSaved(false);
		setDraft((current) => ({ ...current, [key]: value }));
	}

	function toggleWeekday(day: number, checked: boolean) {
		update(
			"closedWeekdays",
			checked
				? [...draft.closedWeekdays, day].sort((a, b) => a - b)
				: draft.closedWeekdays.filter((value) => value !== day),
		);
	}

	function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (!canSave || !payload) {
			return;
		}
		updateSettings.mutate(
			{ branchId, ...payload },
			{ onSuccess: () => setSaved(true) },
		);
	}

	function fieldId(field: keyof Draft) {
		return `${branchId}-${field}`;
	}

	return (
		<form
			onSubmit={handleSubmit}
			aria-label={`Settings for ${branchId}`}
			className="space-y-4 border-t pt-4"
		>
			<h3 className="text-sm font-semibold">Branch settings</h3>

			{!canEdit ? (
				<p className="text-muted-foreground text-xs">
					Only the owner can change branch settings.
				</p>
			) : null}

			<div className="grid gap-3 sm:grid-cols-2">
				<div className="space-y-1">
					<Label htmlFor={fieldId("timezone")}>Timezone</Label>
					<Input
						id={fieldId("timezone")}
						value={draft.timezone}
						onChange={(event) => update("timezone", event.target.value)}
						disabled={!canEdit}
						aria-invalid={Boolean(errors.timezone)}
					/>
					{errors.timezone ? (
						<FieldError
							id={`${fieldId("timezone")}-error`}
							message={errors.timezone}
						/>
					) : null}
				</div>

				<div className="grid grid-cols-2 gap-3">
					<div className="space-y-1">
						<Label htmlFor={fieldId("openingTime")}>Opens</Label>
						<Input
							id={fieldId("openingTime")}
							type="time"
							value={draft.openingTime}
							onChange={(event) => update("openingTime", event.target.value)}
							disabled={!canEdit}
							aria-invalid={Boolean(errors.openingTime)}
						/>
						{errors.openingTime ? (
							<FieldError message={errors.openingTime} />
						) : null}
					</div>
					<div className="space-y-1">
						<Label htmlFor={fieldId("closingTime")}>Closes</Label>
						<Input
							id={fieldId("closingTime")}
							type="time"
							value={draft.closingTime}
							onChange={(event) => update("closingTime", event.target.value)}
							disabled={!canEdit}
							aria-invalid={Boolean(errors.closingTime)}
						/>
						{errors.closingTime ? (
							<FieldError message={errors.closingTime} />
						) : null}
					</div>
				</div>
			</div>

			<fieldset className="space-y-2">
				<legend className="text-xs font-medium">Closed weekdays</legend>
				<div className="flex flex-wrap gap-3">
					{WEEKDAY_LABELS.map((label, day) => (
						<div key={label} className="flex items-center gap-2">
							<Checkbox
								id={`${branchId}-weekday-${day}`}
								checked={draft.closedWeekdays.includes(day)}
								disabled={!canEdit}
								onCheckedChange={(checked) =>
									toggleWeekday(day, checked === true)
								}
							/>
							<Label htmlFor={`${branchId}-weekday-${day}`}>{label}</Label>
						</div>
					))}
				</div>
			</fieldset>

			<div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
				{(
					[
						{
							key: "appointmentSlotMinutes",
							label: "Appointment slot (minutes)",
						},
						{ key: "fittingCapacity", label: "Fitting capacity" },
						{ key: "holdGraceMinutes", label: "Hold grace (minutes)" },
						{ key: "pendingExpiryHours", label: "Pending expiry (hours)" },
						{ key: "maxDiscountPercent", label: "Max discount (%)" },
						{ key: "onlineSaleHoldMinutes", label: "Online hold (minutes)" },
					] as const
				).map((field) => {
					const error = errors[field.key];
					return (
						<div key={field.key} className="space-y-1">
							<Label htmlFor={fieldId(field.key)}>{field.label}</Label>
							<Input
								id={fieldId(field.key)}
								type="number"
								inputMode="numeric"
								value={draft[field.key]}
								onChange={(event) => update(field.key, event.target.value)}
								disabled={!canEdit}
								aria-invalid={Boolean(error)}
							/>
							{error ? <FieldError message={error} /> : null}
						</div>
					);
				})}
			</div>

			<div className="flex items-center gap-2">
				<Checkbox
					id={fieldId("requiresReservationConfirmation")}
					checked={draft.requiresReservationConfirmation}
					disabled={!canEdit}
					onCheckedChange={(checked) =>
						update("requiresReservationConfirmation", checked === true)
					}
				/>
				<Label htmlFor={fieldId("requiresReservationConfirmation")}>
					Reservations require staff confirmation
				</Label>
			</div>

			{updateSettings.error ? (
				<p
					role="alert"
					className="border-destructive/40 bg-destructive/5 text-destructive border p-3 text-sm"
				>
					{getErrorMessage(updateSettings.error)}
				</p>
			) : null}
			{saved ? (
				<p role="status" className="text-sm">
					Branch settings saved.
				</p>
			) : null}

			<Button type="submit" className="min-h-11" disabled={!canSave}>
				{updateSettings.isPending ? "Saving…" : "Save settings"}
			</Button>
		</form>
	);
}
