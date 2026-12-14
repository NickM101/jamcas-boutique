"use client";

import { Button } from "@jamcas-boutique/ui/components/button";
import { Input } from "@jamcas-boutique/ui/components/input";
import { Label } from "@jamcas-boutique/ui/components/label";
import { Skeleton } from "@jamcas-boutique/ui/components/skeleton";
import { Textarea } from "@jamcas-boutique/ui/components/textarea";
import type { Route } from "next";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";

import { StaffErrorState } from "@/app/staff/_components/staff-error-state";
import { isForbidden } from "@/app/staff/_lib/errors";
import { minorToKesInput } from "@/lib/money";

import { AdminTabs } from "./admin-tabs";
import { toApiErrorView } from "./errors";
import { ImagesSection } from "./images-section";
import { StatusBadge } from "./status-badge";
import type { AdminCategory, AdminOccasion, AdminProductDetail } from "./types";
import {
	useAdminCategories,
	useAdminOccasions,
	useAdminProduct,
	useCreateProduct,
	useSetProductActive,
	useUpdateProduct,
} from "./use-admin-catalogue";
import { parseRequiredKes, validateProductSlug } from "./validation";
import { VariantsSection } from "./variants-section";

function FormSkeleton() {
	return (
		<div className="space-y-3" role="status" aria-busy="true">
			<span className="sr-only">Loading product</span>
			<Skeleton className="h-11 w-full" />
			<Skeleton className="h-11 w-full" />
			<Skeleton className="h-24 w-full" />
			<Skeleton className="h-11 w-40" />
		</div>
	);
}

const SELECT_CLASS =
	"border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 h-11 w-full border px-3 text-sm outline-none focus-visible:ring-1";

type FieldErrors = {
	styleNumber?: string;
	slug?: string;
	name?: string;
	description?: string;
	categoryId?: string;
	price?: string;
};

type ProductFormProps = {
	product?: AdminProductDetail;
	categories: AdminCategory[];
	occasions: AdminOccasion[];
};

function ProductForm({ product, categories, occasions }: ProductFormProps) {
	const router = useRouter();
	const createProduct = useCreateProduct();
	const updateProduct = useUpdateProduct();
	const setProductActive = useSetProductActive();

	const styleNumberId = useId();
	const slugId = useId();
	const nameId = useId();
	const descriptionId = useId();
	const categoryId = useId();
	const priceId = useId();
	const activeId = useId();

	const [styleNumber, setStyleNumber] = useState(product?.styleNumber ?? "");
	const [slug, setSlug] = useState(product?.slug ?? "");
	const [name, setName] = useState(product?.name ?? "");
	const [description, setDescription] = useState(product?.description ?? "");
	const [selectedCategoryId, setSelectedCategoryId] = useState(
		product?.categoryId ?? "",
	);
	const [price, setPrice] = useState(
		product ? minorToKesInput(product.basePriceMinor) : "",
	);
	const [occasionIds, setOccasionIds] = useState<string[]>(
		product?.occasions.map((occasion) => occasion.id) ?? [],
	);
	const [active, setActive] = useState(product?.active ?? true);
	const [errors, setErrors] = useState<FieldErrors>({});
	const [notice, setNotice] = useState<string | null>(null);

	const isPending =
		createProduct.isPending ||
		updateProduct.isPending ||
		setProductActive.isPending;
	const mutationError =
		createProduct.error ?? updateProduct.error ?? setProductActive.error;
	const apiError = mutationError ? toApiErrorView(mutationError) : null;

	function toggleOccasion(occasionId: string) {
		setOccasionIds((current) =>
			current.includes(occasionId)
				? current.filter((id) => id !== occasionId)
				: [...current, occasionId],
		);
	}

	function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setNotice(null);
		const priceResult = parseRequiredKes(price);
		const nextErrors: FieldErrors = {};

		if (styleNumber.trim() === "") {
			nextErrors.styleNumber = "Enter the style number.";
		} else if (styleNumber.trim().length > 50) {
			nextErrors.styleNumber = "Style number must be 50 characters or fewer.";
		}
		const slugError = validateProductSlug(slug);
		if (slugError) {
			nextErrors.slug = slugError;
		}
		if (name.trim() === "") {
			nextErrors.name = "Enter the product name.";
		} else if (name.trim().length > 200) {
			nextErrors.name = "Name must be 200 characters or fewer.";
		}
		if (description.length > 2000) {
			nextErrors.description = "Description must be 2,000 characters or fewer.";
		}
		if (selectedCategoryId === "") {
			nextErrors.categoryId = "Choose a category.";
		}
		if (priceResult.error) {
			nextErrors.price = priceResult.error;
		}

		setErrors(nextErrors);
		if (Object.keys(nextErrors).length > 0 || priceResult.minor === null) {
			return;
		}

		const base = {
			styleNumber: styleNumber.trim(),
			...(slug.trim() === "" ? {} : { slug: slug.trim() }),
			name: name.trim(),
			description: description.trim() === "" ? null : description.trim(),
			categoryId: selectedCategoryId,
			basePriceMinor: priceResult.minor,
			occasionIds,
		};

		if (product) {
			updateProduct.mutate(
				{ productId: product.id, ...base },
				{
					onSuccess: () => {
						if (active !== product.active) {
							setProductActive.mutate(
								{ productId: product.id, active },
								{ onSuccess: () => setNotice("Product saved.") },
							);
						} else {
							setNotice("Product saved.");
						}
					},
				},
			);
			return;
		}

		createProduct.mutate(
			{ ...base, active },
			{
				onSuccess: (created) => {
					router.push(`/staff/admin/catalogue/${created.id}` as Route);
				},
			},
		);
	}

	return (
		<form onSubmit={handleSubmit} className="space-y-5" noValidate>
			<div className="grid gap-4 sm:grid-cols-2">
				<div className="space-y-2">
					<Label htmlFor={styleNumberId} className="text-sm">
						Style number
					</Label>
					<Input
						id={styleNumberId}
						data-autofocus
						value={styleNumber}
						onChange={(event) => setStyleNumber(event.target.value)}
						maxLength={50}
						placeholder="e.g. JC-DR-001"
						aria-invalid={Boolean(errors.styleNumber)}
						aria-describedby={
							errors.styleNumber ? `${styleNumberId}-error` : undefined
						}
						className="h-11"
					/>
					{errors.styleNumber ? (
						<p
							id={`${styleNumberId}-error`}
							className="text-destructive text-xs"
						>
							{errors.styleNumber}
						</p>
					) : null}
				</div>

				<div className="space-y-2">
					<Label htmlFor={nameId} className="text-sm">
						Name
					</Label>
					<Input
						id={nameId}
						value={name}
						onChange={(event) => setName(event.target.value)}
						maxLength={200}
						placeholder="e.g. Chuka Wrap Dress"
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
			</div>

			<div className="space-y-2">
				<Label htmlFor={slugId} className="text-sm">
					Slug (optional)
				</Label>
				<Input
					id={slugId}
					value={slug}
					onChange={(event) => setSlug(event.target.value)}
					maxLength={120}
					placeholder="e.g. chuka-wrap-dress"
					aria-invalid={Boolean(errors.slug)}
					aria-describedby={errors.slug ? `${slugId}-error` : `${slugId}-hint`}
					className="h-11"
				/>
				{errors.slug ? (
					<p id={`${slugId}-error`} className="text-destructive text-xs">
						{errors.slug}
					</p>
				) : (
					<p id={`${slugId}-hint`} className="text-muted-foreground text-xs">
						Used in the product URL. Leave blank to generate it from the name.
					</p>
				)}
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
					className="min-h-24"
					placeholder="Fabric, fit and styling notes"
					aria-invalid={Boolean(errors.description)}
					aria-describedby={
						errors.description ? `${descriptionId}-error` : undefined
					}
				/>
				{errors.description ? (
					<p id={`${descriptionId}-error`} className="text-destructive text-xs">
						{errors.description}
					</p>
				) : null}
			</div>

			<div className="grid gap-4 sm:grid-cols-2">
				<div className="space-y-2">
					<Label htmlFor={categoryId} className="text-sm">
						Category
					</Label>
					<select
						id={categoryId}
						value={selectedCategoryId}
						onChange={(event) => setSelectedCategoryId(event.target.value)}
						aria-invalid={Boolean(errors.categoryId)}
						aria-describedby={
							errors.categoryId ? `${categoryId}-error` : undefined
						}
						className={SELECT_CLASS}
					>
						<option value="">Select a category…</option>
						{categories.map((category) => (
							<option key={category.id} value={category.id}>
								{category.name}
								{category.active ? "" : " (inactive)"}
							</option>
						))}
					</select>
					{errors.categoryId ? (
						<p id={`${categoryId}-error`} className="text-destructive text-xs">
							{errors.categoryId}
						</p>
					) : null}
					{categories.length === 0 ? (
						<p className="text-muted-foreground text-xs">
							No categories exist yet.{" "}
							<Link
								href="/staff/admin/taxonomy"
								className="underline underline-offset-4"
							>
								Create one first
							</Link>
							.
						</p>
					) : null}
				</div>

				<div className="space-y-2">
					<Label htmlFor={priceId} className="text-sm">
						Base price (KES)
					</Label>
					<Input
						id={priceId}
						inputMode="decimal"
						value={price}
						onChange={(event) => setPrice(event.target.value)}
						placeholder="e.g. 8,500 or 8500.50"
						aria-invalid={Boolean(errors.price)}
						aria-describedby={errors.price ? `${priceId}-error` : undefined}
						className="h-11"
					/>
					{errors.price ? (
						<p id={`${priceId}-error`} className="text-destructive text-xs">
							{errors.price}
						</p>
					) : (
						<p className="text-muted-foreground text-xs">
							Stored as integer cents; never floating point.
						</p>
					)}
				</div>
			</div>

			<fieldset className="space-y-2">
				<legend className="text-sm font-medium">Occasions</legend>
				{occasions.length === 0 ? (
					<p className="text-muted-foreground text-xs">
						No occasions configured yet.
					</p>
				) : (
					<div className="grid gap-2 sm:grid-cols-2">
						{occasions.map((occasion) => {
							const checkboxId = `occasion-${occasion.id}`;
							return (
								<label
									key={occasion.id}
									htmlFor={checkboxId}
									className="flex min-h-11 items-center gap-2 border px-3 text-sm"
								>
									<input
										id={checkboxId}
										type="checkbox"
										checked={occasionIds.includes(occasion.id)}
										onChange={() => toggleOccasion(occasion.id)}
										className="size-4"
									/>
									<span>
										{occasion.name}
										{occasion.active ? "" : " (inactive)"}
									</span>
								</label>
							);
						})}
					</div>
				)}
			</fieldset>

			<div className="flex items-center gap-2">
				<input
					id={activeId}
					type="checkbox"
					checked={active}
					onChange={(event) => setActive(event.target.checked)}
					className="size-4"
				/>
				<Label htmlFor={activeId} className="text-sm">
					Active (visible in the shop)
				</Label>
			</div>

			{notice ? (
				<p role="status" className="bg-muted/50 border p-3 text-sm">
					{notice}
				</p>
			) : null}

			{apiError ? (
				<p
					role="alert"
					className="border-destructive/40 bg-destructive/5 text-destructive border p-3 text-sm"
				>
					{apiError.message}
				</p>
			) : null}

			<div className="flex flex-col gap-2 sm:flex-row">
				<Button type="submit" className="min-h-11" disabled={isPending}>
					{isPending ? "Saving…" : product ? "Save product" : "Create product"}
				</Button>
				<Link
					href="/staff/admin/catalogue"
					className="border-border hover:bg-muted inline-flex min-h-11 items-center justify-center border px-4 text-sm font-medium"
				>
					Back to catalogue
				</Link>
			</div>
		</form>
	);
}

export function ProductFormScreen({ productId }: { productId?: string }) {
	const product = useAdminProduct(productId);
	const categories = useAdminCategories();
	const occasions = useAdminOccasions();

	const heading = productId ? "Edit product" : "New product";

	return (
		<div className="space-y-6">
			<AdminTabs current="catalogue" />

			<div className="flex flex-wrap items-start justify-between gap-3">
				<div>
					<h1 className="text-2xl font-semibold">{heading}</h1>
					<p className="text-muted-foreground text-sm">
						{productId
							? "Update the piece, its variants and its images."
							: "Add a piece to the catalogue. Variants and images come next."}
					</p>
				</div>
				{product.data ? <StatusBadge active={product.data.active} /> : null}
			</div>

			{productId && product.isPending ? (
				<FormSkeleton />
			) : productId && product.error ? (
				<StaffErrorState
					error={product.error}
					title={
						isForbidden(product.error) ? undefined : "Could not load product"
					}
					onRetry={
						isForbidden(product.error) ? undefined : () => product.refetch()
					}
				/>
			) : productId && !product.data ? (
				<div className="border p-4">
					<p className="font-medium">Product not found.</p>
					<Link
						href="/staff/admin/catalogue"
						className="mt-3 inline-flex min-h-11 items-center underline underline-offset-4"
					>
						Back to catalogue
					</Link>
				</div>
			) : categories.isPending ? (
				<FormSkeleton />
			) : categories.error ? (
				<StaffErrorState
					error={categories.error}
					title={
						isForbidden(categories.error)
							? undefined
							: "Could not load categories"
					}
					onRetry={
						isForbidden(categories.error)
							? undefined
							: () => categories.refetch()
					}
				/>
			) : (
				<>
					<ProductForm
						key={product.data?.id ?? "new"}
						product={product.data}
						categories={categories.data ?? []}
						occasions={occasions.data ?? []}
					/>

					{occasions.error ? (
						<StaffErrorState
							error={occasions.error}
							title="Could not load occasions"
							onRetry={() => occasions.refetch()}
						/>
					) : null}

					{product.data ? (
						<>
							<VariantsSection
								productId={product.data.id}
								variants={product.data.variants}
							/>
							<ImagesSection
								productId={product.data.id}
								images={product.data.images}
							/>
						</>
					) : null}
				</>
			)}
		</div>
	);
}
