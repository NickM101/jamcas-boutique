"use client";

import { Button } from "@jamcas-boutique/ui/components/button";
import { useState } from "react";

import { formatKes } from "@/lib/money";

import { ConfirmDialog } from "./confirm-dialog";
import { StatusBadge } from "./status-badge";
import type { AdminVariant, TrackingMode, VariantFormValues } from "./types";
import {
	useCatalogueAccount,
	useCatalogueBranches,
	useCreateVariant,
	useSetVariantActive,
	useSetVariantTrackingMode,
	useUpdateVariant,
} from "./use-admin-catalogue";
import { VariantDialog } from "./variant-dialog";
import { VariantUnitsPanel } from "./variant-units-panel";

type DialogState =
	{ mode: "create" } | { mode: "edit"; variant: AdminVariant } | null;

type PendingTracking = { variant: AdminVariant; mode: TrackingMode };

type VariantsSectionProps = {
	productId: string;
	variants: AdminVariant[];
};

function TrackingBadge({ mode }: { mode: TrackingMode }) {
	return (
		<span className="border px-2 py-0.5 text-[10px] font-semibold uppercase">
			{mode === "SERIALIZED" ? "Serialized units" : "Quantity tracked"}
		</span>
	);
}

export function VariantsSection({ productId, variants }: VariantsSectionProps) {
	const createVariant = useCreateVariant();
	const updateVariant = useUpdateVariant();
	const setVariantActive = useSetVariantActive();
	const setTrackingMode = useSetVariantTrackingMode();
	const branches = useCatalogueBranches();
	const account = useCatalogueAccount();

	const [dialog, setDialog] = useState<DialogState>(null);
	const [pendingDeactivate, setPendingDeactivate] =
		useState<AdminVariant | null>(null);
	const [pendingTracking, setPendingTracking] =
		useState<PendingTracking | null>(null);

	const canManageTracking = (account.data?.roles ?? []).some(
		(assignment) =>
			assignment.role === "OWNER" || assignment.role === "MANAGER",
	);

	const mutationError =
		createVariant.error ??
		updateVariant.error ??
		setVariantActive.error ??
		setTrackingMode.error;
	const mutationPending =
		createVariant.isPending ||
		updateVariant.isPending ||
		setVariantActive.isPending ||
		setTrackingMode.isPending;

	function submit(values: VariantFormValues) {
		if (dialog?.mode === "edit") {
			updateVariant.mutate(
				{ variantId: dialog.variant.id, ...values },
				{ onSuccess: () => setDialog(null) },
			);
			return;
		}
		createVariant.mutate(
			{ productId, ...values },
			{ onSuccess: () => setDialog(null) },
		);
	}

	return (
		<section aria-labelledby="variants-heading" className="space-y-3">
			<div className="flex flex-wrap items-center justify-between gap-2">
				<div>
					<h2 id="variants-heading" className="text-lg font-semibold">
						Variants
					</h2>
					<p className="text-muted-foreground text-sm">
						One SKU per size and colour. Deactivate instead of deleting.
					</p>
				</div>
				<Button
					type="button"
					variant="outline"
					className="min-h-11"
					onClick={() => {
						createVariant.reset();
						updateVariant.reset();
						setDialog({ mode: "create" });
					}}
				>
					Add variant
				</Button>
			</div>

			{variants.length === 0 ? (
				<p className="text-muted-foreground border p-4 text-sm">
					No variants yet. Add at least one SKU so this product can be sold.
				</p>
			) : (
				<ul aria-label="Product variants" className="space-y-2">
					{variants.map((variant) => (
						<li key={variant.id} className="border p-3">
							<div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
								<div className="min-w-0">
									<div className="flex flex-wrap items-center gap-2">
										<span className="font-mono text-sm font-medium">
											{variant.sku}
										</span>
										<StatusBadge active={variant.active} />
										<TrackingBadge mode={variant.trackingMode} />
									</div>
									<p className="text-muted-foreground mt-1 text-sm">
										{[variant.size ?? "One size", variant.colour]
											.filter(Boolean)
											.join(" · ")}
										{" · "}
										{variant.priceOverrideMinor === null
											? "Base price"
											: formatKes(variant.priceOverrideMinor)}
										{variant.costMinor === null
											? ""
											: ` · Cost ${formatKes(variant.costMinor)}`}
									</p>
								</div>
								<div className="flex flex-wrap gap-2">
									{canManageTracking ? (
										<Button
											type="button"
											variant="outline"
											className="min-h-11"
											aria-label={
												variant.trackingMode === "SERIALIZED"
													? `Switch ${variant.sku} to quantity tracking`
													: `Switch ${variant.sku} to serialized tracking`
											}
											onClick={() => {
												setTrackingMode.reset();
												setPendingTracking({
													variant,
													mode:
														variant.trackingMode === "SERIALIZED"
															? "QUANTITY"
															: "SERIALIZED",
												});
											}}
										>
											{variant.trackingMode === "SERIALIZED"
												? "Switch to quantity"
												: "Switch to serialized"}
										</Button>
									) : null}
									<Button
										type="button"
										variant="outline"
										className="min-h-11"
										aria-label={`Edit variant ${variant.sku}`}
										onClick={() => {
											createVariant.reset();
											updateVariant.reset();
											setDialog({ mode: "edit", variant });
										}}
									>
										Edit
									</Button>
									{variant.active ? (
										<Button
											type="button"
											variant="outline"
											className="min-h-11"
											aria-label={`Deactivate variant ${variant.sku}`}
											onClick={() => setPendingDeactivate(variant)}
										>
											Deactivate
										</Button>
									) : (
										<Button
											type="button"
											variant="outline"
											className="min-h-11"
											aria-label={`Activate variant ${variant.sku}`}
											disabled={setVariantActive.isPending}
											onClick={() =>
												setVariantActive.mutate({
													variantId: variant.id,
													active: true,
												})
											}
										>
											Activate
										</Button>
									)}
								</div>
							</div>
							{variant.trackingMode === "SERIALIZED" ? (
								<VariantUnitsPanel
									key={`units-${variant.id}`}
									variant={variant}
									branches={branches.data ?? []}
									canDamage={canManageTracking}
								/>
							) : null}
						</li>
					))}
				</ul>
			)}

			{dialog ? (
				<VariantDialog
					key={dialog.mode === "edit" ? `edit-${dialog.variant.id}` : "create"}
					open
					variant={dialog.mode === "edit" ? dialog.variant : null}
					onClose={() => setDialog(null)}
					onSubmit={submit}
					isPending={mutationPending}
					error={mutationError}
				/>
			) : null}

			<ConfirmDialog
				open={pendingDeactivate !== null}
				title="Deactivate variant?"
				description={
					pendingDeactivate
						? `${pendingDeactivate.sku} will stop being sold. Stock and sale history stay intact.`
						: undefined
				}
				confirmLabel="Deactivate"
				destructive
				isPending={setVariantActive.isPending}
				error={setVariantActive.error}
				onCancel={() => setPendingDeactivate(null)}
				onConfirm={() => {
					if (!pendingDeactivate) return;
					setVariantActive.mutate(
						{ variantId: pendingDeactivate.id, active: false },
						{ onSuccess: () => setPendingDeactivate(null) },
					);
				}}
			/>

			<ConfirmDialog
				open={pendingTracking !== null}
				title={
					pendingTracking?.mode === "SERIALIZED"
						? "Switch to serialized tracking?"
						: "Switch to quantity tracking?"
				}
				description={
					pendingTracking
						? pendingTracking.mode === "SERIALIZED"
							? `${pendingTracking.variant.sku}: this is only allowed when on-hand and reserved stock are zero and every existing unit is sold or damaged. Each physical garment then needs its own serial.`
							: `${pendingTracking.variant.sku}: this is only allowed when every unit is sold or damaged (closed). Availability then goes back to a single quantity count.`
						: undefined
				}
				note="The API enforces these guards; the change is recorded in the audit log."
				confirmLabel="Switch tracking"
				isPending={setTrackingMode.isPending}
				error={setTrackingMode.error}
				onCancel={() => setPendingTracking(null)}
				onConfirm={() => {
					if (!pendingTracking) return;
					setTrackingMode.mutate(
						{
							variantId: pendingTracking.variant.id,
							mode: pendingTracking.mode,
						},
						{ onSuccess: () => setPendingTracking(null) },
					);
				}}
			/>
		</section>
	);
}
