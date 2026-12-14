"use client";

import { Button } from "@jamcas-boutique/ui/components/button";
import { Skeleton } from "@jamcas-boutique/ui/components/skeleton";
import { useState } from "react";

import { StaffErrorState } from "@/app/staff/_components/staff-error-state";
import { isForbidden } from "@/app/staff/_lib/errors";

import { AdminTabs } from "./admin-tabs";
import { ConfirmDialog } from "./confirm-dialog";
import { StatusBadge } from "./status-badge";
import { CategoryDialog, OccasionDialog } from "./taxonomy-dialogs";
import type { AdminCategory, AdminOccasion } from "./types";
import {
	useAdminCategories,
	useAdminOccasions,
	useCreateCategory,
	useCreateOccasion,
	useSetCategoryActive,
	useSetOccasionActive,
	useUpdateCategory,
	useUpdateOccasion,
} from "./use-admin-catalogue";

type TaxonomyTab = "categories" | "occasions";

function TableSkeleton() {
	return (
		<div className="space-y-2" role="status" aria-busy="true">
			<span className="sr-only">Loading taxonomy</span>
			<Skeleton className="h-16 w-full" />
			<Skeleton className="h-16 w-full" />
			<Skeleton className="h-16 w-full" />
		</div>
	);
}

type CategoryDialogState = { category: AdminCategory | null } | null;
type OccasionDialogState = { occasion: AdminOccasion | null } | null;

export function TaxonomyScreen() {
	const [tab, setTab] = useState<TaxonomyTab>("categories");

	const categories = useAdminCategories();
	const occasions = useAdminOccasions();

	const createCategory = useCreateCategory();
	const updateCategory = useUpdateCategory();
	const setCategoryActive = useSetCategoryActive();
	const createOccasion = useCreateOccasion();
	const updateOccasion = useUpdateOccasion();
	const setOccasionActive = useSetOccasionActive();

	const [categoryDialog, setCategoryDialog] =
		useState<CategoryDialogState>(null);
	const [occasionDialog, setOccasionDialog] =
		useState<OccasionDialogState>(null);
	const [pendingCategoryDeactivate, setPendingCategoryDeactivate] =
		useState<AdminCategory | null>(null);
	const [pendingOccasionDeactivate, setPendingOccasionDeactivate] =
		useState<AdminOccasion | null>(null);

	const categoryMutationError =
		createCategory.error ?? updateCategory.error ?? setCategoryActive.error;
	const occasionMutationError =
		createOccasion.error ?? updateOccasion.error ?? setOccasionActive.error;
	const categoryPending =
		createCategory.isPending ||
		updateCategory.isPending ||
		setCategoryActive.isPending;
	const occasionPending =
		createOccasion.isPending ||
		updateOccasion.isPending ||
		setOccasionActive.isPending;

	return (
		<div className="space-y-6">
			<AdminTabs current="taxonomy" />

			<div>
				<h1 className="text-2xl font-semibold">Categories & occasions</h1>
				<p className="text-muted-foreground text-sm">
					Group the catalogue and label outfits for occasions. Referenced rows
					are deactivated, never deleted.
				</p>
			</div>

			<div role="tablist" aria-label="Taxonomy sections" className="flex gap-1">
				<button
					type="button"
					role="tab"
					id="taxonomy-tab-categories"
					aria-selected={tab === "categories"}
					aria-controls="taxonomy-panel-categories"
					onClick={() => setTab("categories")}
					className={`inline-flex min-h-11 items-center border-b-2 px-4 text-sm font-medium ${
						tab === "categories"
							? "border-primary text-foreground"
							: "text-muted-foreground border-transparent"
					}`}
				>
					Categories
				</button>
				<button
					type="button"
					role="tab"
					id="taxonomy-tab-occasions"
					aria-selected={tab === "occasions"}
					aria-controls="taxonomy-panel-occasions"
					onClick={() => setTab("occasions")}
					className={`inline-flex min-h-11 items-center border-b-2 px-4 text-sm font-medium ${
						tab === "occasions"
							? "border-primary text-foreground"
							: "text-muted-foreground border-transparent"
					}`}
				>
					Occasions
				</button>
			</div>

			{tab === "categories" ? (
				<section
					id="taxonomy-panel-categories"
					role="tabpanel"
					aria-labelledby="taxonomy-tab-categories"
					className="space-y-3"
				>
					<div className="flex flex-wrap items-center justify-between gap-2">
						<h2 className="text-lg font-semibold">Categories</h2>
						<Button
							type="button"
							variant="outline"
							className="min-h-11"
							onClick={() => {
								createCategory.reset();
								updateCategory.reset();
								setCategoryDialog({ category: null });
							}}
						>
							New category
						</Button>
					</div>

					{categories.isPending ? (
						<TableSkeleton />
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
					) : (categories.data ?? []).length === 0 ? (
						<p className="text-muted-foreground border p-4 text-sm">
							No categories yet. Create one to start adding products.
						</p>
					) : (
						<ul aria-label="Categories" className="space-y-2">
							{(categories.data ?? []).map((category) => {
								const parent = (categories.data ?? []).find(
									(candidate) => candidate.id === category.parentId,
								);
								return (
									<li
										key={category.id}
										className={`border p-3 ${category.active ? "" : "bg-muted/40"}`}
									>
										<div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
											<div className="min-w-0">
												<div className="flex flex-wrap items-center gap-2">
													<span className="font-medium">{category.name}</span>
													<StatusBadge active={category.active} />
												</div>
												<p className="text-muted-foreground mt-1 text-sm">
													/{category.slug}
													{parent ? ` · under ${parent.name}` : ""}
												</p>
											</div>
											<div className="flex flex-wrap gap-2">
												<Button
													type="button"
													variant="outline"
													className="min-h-11"
													aria-label={`Edit category ${category.name}`}
													onClick={() => {
														createCategory.reset();
														updateCategory.reset();
														setCategoryDialog({ category });
													}}
												>
													Edit
												</Button>
												{category.active ? (
													<Button
														type="button"
														variant="outline"
														className="min-h-11"
														aria-label={`Deactivate category ${category.name}`}
														onClick={() =>
															setPendingCategoryDeactivate(category)
														}
													>
														Deactivate
													</Button>
												) : (
													<Button
														type="button"
														variant="outline"
														className="min-h-11"
														aria-label={`Activate category ${category.name}`}
														disabled={setCategoryActive.isPending}
														onClick={() =>
															setCategoryActive.mutate({
																categoryId: category.id,
																active: true,
															})
														}
													>
														Activate
													</Button>
												)}
											</div>
										</div>
									</li>
								);
							})}
						</ul>
					)}
				</section>
			) : (
				<section
					id="taxonomy-panel-occasions"
					role="tabpanel"
					aria-labelledby="taxonomy-tab-occasions"
					className="space-y-3"
				>
					<div className="flex flex-wrap items-center justify-between gap-2">
						<h2 className="text-lg font-semibold">Occasions</h2>
						<Button
							type="button"
							variant="outline"
							className="min-h-11"
							onClick={() => {
								createOccasion.reset();
								updateOccasion.reset();
								setOccasionDialog({ occasion: null });
							}}
						>
							New occasion
						</Button>
					</div>

					{occasions.isPending ? (
						<TableSkeleton />
					) : occasions.error ? (
						<StaffErrorState
							error={occasions.error}
							title={
								isForbidden(occasions.error)
									? undefined
									: "Could not load occasions"
							}
							onRetry={
								isForbidden(occasions.error)
									? undefined
									: () => occasions.refetch()
							}
						/>
					) : (occasions.data ?? []).length === 0 ? (
						<p className="text-muted-foreground border p-4 text-sm">
							No occasions yet. Add weddings, workwear, church and more.
						</p>
					) : (
						<ul aria-label="Occasions" className="space-y-2">
							{(occasions.data ?? []).map((occasion) => (
								<li
									key={occasion.id}
									className={`border p-3 ${occasion.active ? "" : "bg-muted/40"}`}
								>
									<div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
										<div className="min-w-0">
											<div className="flex flex-wrap items-center gap-2">
												<span className="font-medium">{occasion.name}</span>
												<StatusBadge active={occasion.active} />
											</div>
											<p className="text-muted-foreground mt-1 text-sm">
												/{occasion.slug}
											</p>
										</div>
										<div className="flex flex-wrap gap-2">
											<Button
												type="button"
												variant="outline"
												className="min-h-11"
												aria-label={`Edit occasion ${occasion.name}`}
												onClick={() => {
													createOccasion.reset();
													updateOccasion.reset();
													setOccasionDialog({ occasion });
												}}
											>
												Edit
											</Button>
											{occasion.active ? (
												<Button
													type="button"
													variant="outline"
													className="min-h-11"
													aria-label={`Deactivate occasion ${occasion.name}`}
													onClick={() => setPendingOccasionDeactivate(occasion)}
												>
													Deactivate
												</Button>
											) : (
												<Button
													type="button"
													variant="outline"
													className="min-h-11"
													aria-label={`Activate occasion ${occasion.name}`}
													disabled={setOccasionActive.isPending}
													onClick={() =>
														setOccasionActive.mutate({
															occasionId: occasion.id,
															active: true,
														})
													}
												>
													Activate
												</Button>
											)}
										</div>
									</div>
								</li>
							))}
						</ul>
					)}
				</section>
			)}

			{categoryDialog ? (
				<CategoryDialog
					key={categoryDialog.category?.id ?? "new-category"}
					open
					category={categoryDialog.category}
					categories={categories.data ?? []}
					onClose={() => setCategoryDialog(null)}
					onSubmit={(values) => {
						if (categoryDialog.category) {
							updateCategory.mutate(
								{ categoryId: categoryDialog.category.id, ...values },
								{ onSuccess: () => setCategoryDialog(null) },
							);
						} else {
							createCategory.mutate(values, {
								onSuccess: () => setCategoryDialog(null),
							});
						}
					}}
					isPending={categoryPending}
					error={categoryMutationError}
				/>
			) : null}

			{occasionDialog ? (
				<OccasionDialog
					key={occasionDialog.occasion?.id ?? "new-occasion"}
					open
					occasion={occasionDialog.occasion}
					onClose={() => setOccasionDialog(null)}
					onSubmit={(values) => {
						if (occasionDialog.occasion) {
							updateOccasion.mutate(
								{ occasionId: occasionDialog.occasion.id, ...values },
								{ onSuccess: () => setOccasionDialog(null) },
							);
						} else {
							createOccasion.mutate(values, {
								onSuccess: () => setOccasionDialog(null),
							});
						}
					}}
					isPending={occasionPending}
					error={occasionMutationError}
				/>
			) : null}

			<ConfirmDialog
				open={pendingCategoryDeactivate !== null}
				title="Deactivate category?"
				description={
					pendingCategoryDeactivate
						? `${pendingCategoryDeactivate.name} will no longer be offered for new products.`
						: undefined
				}
				confirmLabel="Deactivate"
				destructive
				isPending={setCategoryActive.isPending}
				error={setCategoryActive.error}
				onCancel={() => setPendingCategoryDeactivate(null)}
				onConfirm={() => {
					if (!pendingCategoryDeactivate) return;
					setCategoryActive.mutate(
						{
							categoryId: pendingCategoryDeactivate.id,
							active: false,
						},
						{ onSuccess: () => setPendingCategoryDeactivate(null) },
					);
				}}
			/>

			<ConfirmDialog
				open={pendingOccasionDeactivate !== null}
				title="Deactivate occasion?"
				description={
					pendingOccasionDeactivate
						? `${pendingOccasionDeactivate.name} will be hidden from browsing.`
						: undefined
				}
				confirmLabel="Deactivate"
				destructive
				isPending={setOccasionActive.isPending}
				error={setOccasionActive.error}
				onCancel={() => setPendingOccasionDeactivate(null)}
				onConfirm={() => {
					if (!pendingOccasionDeactivate) return;
					setOccasionActive.mutate(
						{
							occasionId: pendingOccasionDeactivate.id,
							active: false,
						},
						{ onSuccess: () => setPendingOccasionDeactivate(null) },
					);
				}}
			/>
		</div>
	);
}
