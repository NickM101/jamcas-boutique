"use client";

import { Button } from "@jamcas-boutique/ui/components/button";
import { Input } from "@jamcas-boutique/ui/components/input";
import { Label } from "@jamcas-boutique/ui/components/label";
import { Skeleton } from "@jamcas-boutique/ui/components/skeleton";
import { Textarea } from "@jamcas-boutique/ui/components/textarea";
import { useState } from "react";

import { EngagementConsentCard } from "@/features/engagement/consent-card";

import { getMeasurementErrorMessage } from "./errors";
import {
	cmToInput,
	convertInput,
	MEASUREMENT_FIELDS,
	type MeasurementFieldKey,
	type MeasurementUnitValue,
	parseMeasurementInput,
} from "./format";
import { MeasurementHistory } from "./measurement-history";
import type { MeasurementSnapshot } from "./types";
import {
	useCreateMeasurement,
	useMyMeasurements,
	useRemoveMeasurement,
	useUpdateMeasurement,
} from "./use-measurements";

type FieldValues = Record<MeasurementFieldKey, string>;
type FormErrors = Partial<Record<MeasurementFieldKey | "form", string>>;

function emptyValues(): FieldValues {
	return {
		bustCm: "",
		waistCm: "",
		hipsCm: "",
		heightCm: "",
		inseamCm: "",
		shoulderCm: "",
		sleeveCm: "",
	};
}

const UNIT_OPTIONS: { value: MeasurementUnitValue; label: string }[] = [
	{ value: "CM", label: "Centimetres (cm)" },
	{ value: "IN", label: "Inches (in)" },
];

/**
 * Signed-in customer measurement history: a new dated snapshot per save, with
 * edit and two-step delete, plus the personalisation consent card.
 *
 * Values are always sent to the API in centimetres; the unit toggle only
 * changes how values are displayed and typed.
 */
export function MeasurementsAccount() {
	const measurements = useMyMeasurements();
	const createMeasurement = useCreateMeasurement();
	const updateMeasurement = useUpdateMeasurement();
	const removeMeasurement = useRemoveMeasurement();

	const [unit, setUnit] = useState<MeasurementUnitValue>("CM");
	const [values, setValues] = useState<FieldValues>(emptyValues);
	const [notes, setNotes] = useState("");
	const [editingId, setEditingId] = useState<string | null>(null);
	const [errors, setErrors] = useState<FormErrors>({});
	const [status, setStatus] = useState<string | null>(null);

	const activeMutation = editingId ? updateMeasurement : createMeasurement;
	const deletePendingId = removeMeasurement.isPending
		? (removeMeasurement.variables?.id ?? null)
		: null;

	function resetForm() {
		setValues(emptyValues());
		setNotes("");
		setEditingId(null);
		setErrors({});
	}

	function handleUnitChange(next: MeasurementUnitValue) {
		if (next === unit) {
			return;
		}
		setValues((current) => {
			const converted = { ...current };
			for (const field of MEASUREMENT_FIELDS) {
				converted[field.key] = convertInput(current[field.key], unit, next);
			}
			return converted;
		});
		setErrors({});
		setUnit(next);
	}

	function updateField(key: MeasurementFieldKey, raw: string) {
		setValues((current) => ({ ...current, [key]: raw }));
		setErrors((current) => {
			const next = { ...current };
			delete next[key];
			delete next.form;
			return next;
		});
	}

	function startEdit(snapshot: MeasurementSnapshot) {
		createMeasurement.reset();
		updateMeasurement.reset();
		removeMeasurement.reset();
		setEditingId(snapshot.id);
		setValues(() => {
			const next = emptyValues();
			for (const field of MEASUREMENT_FIELDS) {
				next[field.key] = cmToInput(snapshot[field.key], unit);
			}
			return next;
		});
		setNotes(snapshot.notes ?? "");
		setErrors({});
		setStatus(null);
		document
			.getElementById("measurements-form")
			?.scrollIntoView?.({ block: "start" });
	}

	function handleDelete(id: string) {
		removeMeasurement.reset();
		removeMeasurement.mutate({ id });
	}

	function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();

		const parsed = {} as Record<MeasurementFieldKey, number | null>;
		const nextErrors: FormErrors = {};
		let filled = 0;

		for (const field of MEASUREMENT_FIELDS) {
			const result = parseMeasurementInput(values[field.key], unit);
			parsed[field.key] = result.cm;
			if (result.error) {
				nextErrors[field.key] = result.error;
			}
			if (result.cm !== null) {
				filled += 1;
			}
		}

		const trimmedNotes = notes.trim();
		if (filled === 0) {
			nextErrors.form = "Enter at least one measurement.";
		}
		if (trimmedNotes.length > 1000) {
			nextErrors.form = "Notes must be 1000 characters or fewer.";
		}

		setErrors(nextErrors);
		if (Object.keys(nextErrors).length > 0) {
			return;
		}

		setStatus(null);
		if (editingId) {
			updateMeasurement.mutate(
				{ id: editingId, unit, notes: trimmedNotes || null, ...parsed },
				{
					onSuccess: () => {
						setStatus("Measurements updated.");
						resetForm();
					},
				},
			);
			return;
		}

		const createValues: Partial<Record<MeasurementFieldKey, number>> = {};
		for (const field of MEASUREMENT_FIELDS) {
			const value = parsed[field.key];
			if (value !== null) {
				createValues[field.key] = value;
			}
		}
		createMeasurement.mutate(
			{ ...createValues, unit, notes: trimmedNotes || null },
			{
				onSuccess: () => {
					setStatus("Measurements saved.");
					resetForm();
				},
			},
		);
	}

	const filledCount = MEASUREMENT_FIELDS.filter(
		(field) => values[field.key].trim().length > 0,
	).length;

	return (
		<div className="space-y-8">
			<form
				id="measurements-form"
				onSubmit={handleSubmit}
				aria-label={editingId ? "Edit measurements" : "Add measurements"}
				className="bg-card space-y-4 border p-4 sm:p-5"
				noValidate
			>
				<div className="flex flex-wrap items-baseline justify-between gap-2">
					<h2 className="text-lg font-semibold">
						{editingId ? "Edit snapshot" : "Add a snapshot"}
					</h2>
					<fieldset className="flex items-center gap-2">
						<legend className="sr-only">Display unit</legend>
						{UNIT_OPTIONS.map((option) => (
							<Button
								key={option.value}
								type="button"
								size="sm"
								variant={unit === option.value ? "default" : "outline"}
								aria-pressed={unit === option.value}
								className="min-h-11"
								onClick={() => handleUnitChange(option.value)}
							>
								{option.label}
							</Button>
						))}
					</fieldset>
				</div>

				<p className="text-muted-foreground text-xs">
					Values are 20–300 cm in half-centimetre steps and are always saved in
					centimetres.
					{unit === "IN"
						? " Inch entries are rounded to the nearest half centimetre."
						: ""}
				</p>

				{filledCount > 0 ? (
					<p aria-live="polite" className="text-muted-foreground text-xs">
						{filledCount} of {MEASUREMENT_FIELDS.length} fields filled
					</p>
				) : null}

				<div className="grid gap-3 sm:grid-cols-2">
					{MEASUREMENT_FIELDS.map((field) => {
						const inputId = `measurement-${field.key}`;
						const error = errors[field.key];

						return (
							<div key={field.key} className="space-y-1">
								<Label htmlFor={inputId}>
									{field.label}{" "}
									<span className="text-muted-foreground">
										({unit === "CM" ? "cm" : "in"})
									</span>
								</Label>
								<Input
									id={inputId}
									name={field.key}
									type="number"
									inputMode="decimal"
									step={unit === "CM" ? "0.5" : "0.1"}
									value={values[field.key]}
									onChange={(event) =>
										updateField(field.key, event.target.value)
									}
									aria-invalid={Boolean(error)}
									aria-describedby={error ? `${inputId}-error` : undefined}
									className="h-11"
								/>
								{error ? (
									<p
										id={`${inputId}-error`}
										className="text-destructive text-sm"
									>
										{error}
									</p>
								) : null}
							</div>
						);
					})}
				</div>

				<div className="space-y-1">
					<Label htmlFor="measurement-notes">
						Notes <span className="text-muted-foreground">(optional)</span>
					</Label>
					<Textarea
						id="measurement-notes"
						name="notes"
						maxLength={1000}
						value={notes}
						onChange={(event) => setNotes(event.target.value)}
						placeholder="Fitting notes, e.g. measured when you visited the boutique."
					/>
				</div>

				{errors.form ? (
					<p role="alert" className="text-destructive text-sm">
						{errors.form}
					</p>
				) : null}

				{activeMutation.error ? (
					<p
						role="alert"
						className="border-destructive/40 bg-destructive/5 border p-3 text-sm"
					>
						{getMeasurementErrorMessage(activeMutation.error)}
					</p>
				) : null}

				{status ? (
					<p
						role="status"
						className="border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm"
					>
						{status}
					</p>
				) : null}

				<div className="flex flex-col gap-2 sm:flex-row">
					<Button
						type="submit"
						size="lg"
						className="min-h-11"
						disabled={activeMutation.isPending}
					>
						{activeMutation.isPending
							? "Saving…"
							: editingId
								? "Save changes"
								: "Save measurements"}
					</Button>
					{editingId ? (
						<Button
							type="button"
							variant="outline"
							size="lg"
							className="min-h-11"
							onClick={() => {
								updateMeasurement.reset();
								resetForm();
							}}
						>
							Cancel edit
						</Button>
					) : null}
				</div>
			</form>

			<section
				aria-labelledby="measurement-history-heading"
				className="space-y-3"
			>
				<h2 id="measurement-history-heading" className="text-lg font-semibold">
					History
				</h2>

				{removeMeasurement.error ? (
					<p
						role="alert"
						className="border-destructive/40 bg-destructive/5 border p-3 text-sm"
					>
						{getMeasurementErrorMessage(removeMeasurement.error)}
					</p>
				) : null}

				{measurements.isPending ? (
					<div className="space-y-2" role="status" aria-busy="true">
						<span className="sr-only">Loading measurements</span>
						<Skeleton className="h-32 w-full" />
						<Skeleton className="h-32 w-full" />
					</div>
				) : measurements.isError ? (
					<div
						role="alert"
						className="border-destructive/40 bg-destructive/5 space-y-3 border p-4"
					>
						<h3 className="text-lg font-semibold">
							Could not load your measurements
						</h3>
						<p className="text-muted-foreground text-sm">
							{getMeasurementErrorMessage(measurements.error)}
						</p>
						<Button
							variant="outline"
							className="min-h-11"
							onClick={() => measurements.refetch()}
						>
							Try again
						</Button>
					</div>
				) : (
					<MeasurementHistory
						snapshots={measurements.data}
						displayUnit={unit}
						editingId={editingId}
						deletePendingId={deletePendingId}
						onEdit={startEdit}
						onDelete={handleDelete}
					/>
				)}
			</section>

			<EngagementConsentCard />
		</div>
	);
}
