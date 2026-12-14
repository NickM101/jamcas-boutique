"use client";

import { Button } from "@jamcas-boutique/ui/components/button";
import { Input } from "@jamcas-boutique/ui/components/input";
import { Label } from "@jamcas-boutique/ui/components/label";
import { Textarea } from "@jamcas-boutique/ui/components/textarea";
import { useId, useState } from "react";

import { Dialog } from "@/app/staff/_components/dialog";

import { toApiErrorView } from "./errors";
import type {
	AdminCategory,
	AdminOccasion,
	CategoryFormValues,
	OccasionFormValues,
} from "./types";

const SELECT_CLASS =
	"border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 h-11 w-full border px-3 text-sm outline-none focus-visible:ring-1";

type CategoryErrors = {
	name?: string;
	slug?: string;
	description?: string;
};

type CategoryDialogProps = {
	open: boolean;
	/** null means "create". */
	category: AdminCategory | null;
	categories: AdminCategory[];
	onClose: () => void;
	onSubmit: (values: CategoryFormValues) => void;
	isPending: boolean;
	error: unknown;
};

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function CategoryDialog({
	open,
	category,
	categories,
	onClose,
	onSubmit,
	isPending,
	error,
}: CategoryDialogProps) {
	const formId = useId();
	const nameId = useId();
	const slugId = useId();
	const descriptionId = useId();
	const parentId = useId();

	const [name, setName] = useState(category?.name ?? "");
	const [slug, setSlug] = useState(category?.slug ?? "");
	const [description, setDescription] = useState(category?.description ?? "");
	const [selectedParentId, setSelectedParentId] = useState(
		category?.parentId ?? "",
	);
	const [errors, setErrors] = useState<CategoryErrors>({});

	const apiError = error ? toApiErrorView(error) : null;
	const slugConflict = apiError?.code === "CONFLICT";

	function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const nextErrors: CategoryErrors = {};
		const trimmedName = name.trim();
		const trimmedSlug = slug.trim();

		if (trimmedName === "") {
			nextErrors.name = "Enter the category name.";
		} else if (trimmedName.length > 120) {
			nextErrors.name = "Name must be 120 characters or fewer.";
		}
		if (trimmedSlug === "") {
			nextErrors.slug = "Enter the slug.";
		} else if (!SLUG_PATTERN.test(trimmedSlug)) {
			nextErrors.slug =
				"Use lowercase letters, numbers and single dashes, e.g. dresses.";
		}
		if (description.length > 2000) {
			nextErrors.description = "Description must be 2,000 characters or fewer.";
		}

		setErrors(nextErrors);
		if (Object.keys(nextErrors).length > 0) {
			return;
		}

		onSubmit({
			name: trimmedName,
			slug: trimmedSlug,
			description: description.trim() === "" ? null : description.trim(),
			parentId: selectedParentId === "" ? null : selectedParentId,
		});
	}

	// A category cannot be its own parent, nor sit under one of its descendants.
	const excludedParentIds = new Set<string>();
	if (category) {
		excludedParentIds.add(category.id);
		let expanded = true;
		while (expanded) {
			expanded = false;
			for (const candidate of categories) {
				if (
					candidate.parentId &&
					excludedParentIds.has(candidate.parentId) &&
					!excludedParentIds.has(candidate.id)
				) {
					excludedParentIds.add(candidate.id);
					expanded = true;
				}
			}
		}
	}
	const parentOptions = categories.filter(
		(candidate) => !excludedParentIds.has(candidate.id),
	);

	return (
		<Dialog
			open={open}
			title={category ? "Edit category" : "New category"}
			description="Categories group the catalogue and power browsing."
			onClose={onClose}
			closeDisabled={isPending}
			footer={
				<>
					<Button
						type="button"
						variant="outline"
						className="min-h-11"
						onClick={onClose}
						disabled={isPending}
					>
						Cancel
					</Button>
					<Button
						type="submit"
						form={formId}
						className="min-h-11"
						disabled={isPending}
					>
						{isPending ? "Saving…" : category ? "Save category" : "Create"}
					</Button>
				</>
			}
		>
			<form
				id={formId}
				onSubmit={handleSubmit}
				className="space-y-4"
				noValidate
			>
				<div className="space-y-2">
					<Label htmlFor={nameId} className="text-sm">
						Name
					</Label>
					<Input
						id={nameId}
						data-autofocus
						value={name}
						onChange={(event) => setName(event.target.value)}
						maxLength={120}
						placeholder="e.g. Dresses"
						aria-invalid={Boolean(errors.name)}
						aria-describedby={errors.name ? `${nameId}-error` : undefined}
						className="h-11"
					/>
					{errors.name ? (
						<p id={`${nameId}-error`} className="text-destructive text-xs">
							{errors.name}
						</p>
					) : null}
				</div>

				<div className="space-y-2">
					<Label htmlFor={slugId} className="text-sm">
						Slug
					</Label>
					<Input
						id={slugId}
						value={slug}
						onChange={(event) => setSlug(event.target.value)}
						maxLength={120}
						placeholder="e.g. dresses"
						aria-invalid={Boolean(errors.slug) || slugConflict}
						aria-describedby={
							errors.slug || slugConflict ? `${slugId}-error` : undefined
						}
						className="h-11"
					/>
					{errors.slug ? (
						<p id={`${slugId}-error`} className="text-destructive text-xs">
							{errors.slug}
						</p>
					) : slugConflict ? (
						<p id={`${slugId}-error`} className="text-destructive text-xs">
							That slug is already in use.
						</p>
					) : null}
				</div>

				<div className="space-y-2">
					<Label htmlFor={parentId} className="text-sm">
						Parent category (optional)
					</Label>
					<select
						id={parentId}
						value={selectedParentId}
						onChange={(event) => setSelectedParentId(event.target.value)}
						className={SELECT_CLASS}
					>
						<option value="">No parent</option>
						{parentOptions.map((candidate) => (
							<option key={candidate.id} value={candidate.id}>
								{candidate.name}
								{candidate.active ? "" : " (inactive)"}
							</option>
						))}
					</select>
				</div>

				<div className="space-y-2">
					<Label htmlFor={descriptionId} className="text-sm">
						Description (optional)
					</Label>
					<Textarea
						id={descriptionId}
						value={description}
						onChange={(event) => setDescription(event.target.value)}
						maxLength={2000}
						className="min-h-20"
					/>
					{errors.description ? (
						<p
							id={`${descriptionId}-error`}
							className="text-destructive text-xs"
						>
							{errors.description}
						</p>
					) : null}
				</div>

				{apiError ? (
					<p
						role="alert"
						className="border-destructive/40 bg-destructive/5 text-destructive border p-3 text-sm"
					>
						{apiError.message}
					</p>
				) : null}
			</form>
		</Dialog>
	);
}

type OccasionErrors = {
	name?: string;
	slug?: string;
	description?: string;
};

type OccasionDialogProps = {
	open: boolean;
	/** null means "create". */
	occasion: AdminOccasion | null;
	onClose: () => void;
	onSubmit: (values: OccasionFormValues) => void;
	isPending: boolean;
	error: unknown;
};

export function OccasionDialog({
	open,
	occasion,
	onClose,
	onSubmit,
	isPending,
	error,
}: OccasionDialogProps) {
	const formId = useId();
	const nameId = useId();
	const slugId = useId();
	const descriptionId = useId();

	const [name, setName] = useState(occasion?.name ?? "");
	const [slug, setSlug] = useState(occasion?.slug ?? "");
	const [description, setDescription] = useState(occasion?.description ?? "");
	const [errors, setErrors] = useState<OccasionErrors>({});

	const apiError = error ? toApiErrorView(error) : null;
	const slugConflict = apiError?.code === "CONFLICT";

	function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const nextErrors: OccasionErrors = {};
		const trimmedName = name.trim();
		const trimmedSlug = slug.trim();

		if (trimmedName === "") {
			nextErrors.name = "Enter the occasion name.";
		} else if (trimmedName.length > 120) {
			nextErrors.name = "Name must be 120 characters or fewer.";
		}
		if (trimmedSlug === "") {
			nextErrors.slug = "Enter the slug.";
		} else if (!SLUG_PATTERN.test(trimmedSlug)) {
			nextErrors.slug =
				"Use lowercase letters, numbers and single dashes, e.g. weddings.";
		}
		if (description.length > 2000) {
			nextErrors.description = "Description must be 2,000 characters or fewer.";
		}

		setErrors(nextErrors);
		if (Object.keys(nextErrors).length > 0) {
			return;
		}

		onSubmit({
			name: trimmedName,
			slug: trimmedSlug,
			description: description.trim() === "" ? null : description.trim(),
		});
	}

	return (
		<Dialog
			open={open}
			title={occasion ? "Edit occasion" : "New occasion"}
			description="Occasions power 'styled for' browsing and recommendations."
			onClose={onClose}
			closeDisabled={isPending}
			footer={
				<>
					<Button
						type="button"
						variant="outline"
						className="min-h-11"
						onClick={onClose}
						disabled={isPending}
					>
						Cancel
					</Button>
					<Button
						type="submit"
						form={formId}
						className="min-h-11"
						disabled={isPending}
					>
						{isPending ? "Saving…" : occasion ? "Save occasion" : "Create"}
					</Button>
				</>
			}
		>
			<form
				id={formId}
				onSubmit={handleSubmit}
				className="space-y-4"
				noValidate
			>
				<div className="space-y-2">
					<Label htmlFor={nameId} className="text-sm">
						Name
					</Label>
					<Input
						id={nameId}
						data-autofocus
						value={name}
						onChange={(event) => setName(event.target.value)}
						maxLength={120}
						placeholder="e.g. Weddings"
						aria-invalid={Boolean(errors.name)}
						aria-describedby={errors.name ? `${nameId}-error` : undefined}
						className="h-11"
					/>
					{errors.name ? (
						<p id={`${nameId}-error`} className="text-destructive text-xs">
							{errors.name}
						</p>
					) : null}
				</div>

				<div className="space-y-2">
					<Label htmlFor={slugId} className="text-sm">
						Slug
					</Label>
					<Input
						id={slugId}
						value={slug}
						onChange={(event) => setSlug(event.target.value)}
						maxLength={120}
						placeholder="e.g. weddings"
						aria-invalid={Boolean(errors.slug) || slugConflict}
						aria-describedby={
							errors.slug || slugConflict ? `${slugId}-error` : undefined
						}
						className="h-11"
					/>
					{errors.slug ? (
						<p id={`${slugId}-error`} className="text-destructive text-xs">
							{errors.slug}
						</p>
					) : slugConflict ? (
						<p id={`${slugId}-error`} className="text-destructive text-xs">
							That slug is already in use.
						</p>
					) : null}
				</div>

				<div className="space-y-2">
					<Label htmlFor={descriptionId} className="text-sm">
						Description (optional)
					</Label>
					<Textarea
						id={descriptionId}
						value={description}
						onChange={(event) => setDescription(event.target.value)}
						maxLength={2000}
						className="min-h-20"
					/>
					{errors.description ? (
						<p
							id={`${descriptionId}-error`}
							className="text-destructive text-xs"
						>
							{errors.description}
						</p>
					) : null}
				</div>

				{apiError ? (
					<p
						role="alert"
						className="border-destructive/40 bg-destructive/5 text-destructive border p-3 text-sm"
					>
						{apiError.message}
					</p>
				) : null}
			</form>
		</Dialog>
	);
}
