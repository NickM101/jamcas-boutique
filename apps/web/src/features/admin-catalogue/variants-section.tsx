"use client";

import { Button } from "@jamcas-boutique/ui/components/button";
import { useState } from "react";

import { formatKes } from "@/lib/money";

import { ConfirmDialog } from "./confirm-dialog";
import { StatusBadge } from "./status-badge";
import type { AdminVariant, VariantFormValues } from "./types";
import {
	useCreateVariant,
	useSetVariantActive,
	useUpdateVariant,
} from "./use-admin-catalogue";
import { VariantDialog } from "./variant-dialog";

type DialogState =
	{ mode: "create" } | { mode: "edit"; variant: AdminVariant } | null;

type VariantsSectionProps = {
	productId: string;
	variants: AdminVariant[];
};

export function VariantsSection({ productId, variants }: VariantsSectionProps) {
	const createVariant = useCreateVariant();
	const updateVariant = useUpdateVariant();
	const setVariantActive = useSetVariantActive();

	const [dialog, setDialog] = useState<DialogState>(null);
	const [pendingDeactivate, setPendingDeactivate] =
		useState<AdminVariant | null>(null);

	const mutationError =
		createVariant.error ?? updateVariant.error ?? setVariantActive.error;
	const mutationPending =
		createVariant.isPending ||
		updateVariant.isPending ||
		setVariantActive.isPending;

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
		</section>
	);
}
