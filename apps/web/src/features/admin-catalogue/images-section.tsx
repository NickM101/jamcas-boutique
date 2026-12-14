"use client";

import { Button } from "@jamcas-boutique/ui/components/button";
import { Input } from "@jamcas-boutique/ui/components/input";
import { Label } from "@jamcas-boutique/ui/components/label";
import { useId, useRef, useState } from "react";

import { ConfirmDialog } from "./confirm-dialog";
import { toApiErrorView } from "./errors";
import type { AdminImage } from "./types";
import {
	useRemoveProductImage,
	useReorderProductImages,
	useSetPrimaryProductImage,
	useUploadProductImage,
} from "./use-admin-catalogue";
import { IMAGE_ACCEPT, validateImageFile } from "./validation";

type ImagesSectionProps = {
	productId: string;
	images: AdminImage[];
};

export function ImagesSection({ productId, images }: ImagesSectionProps) {
	const fileInputId = useId();
	const altId = useId();
	const fileInputRef = useRef<HTMLInputElement>(null);

	const upload = useUploadProductImage();
	const reorder = useReorderProductImages();
	const remove = useRemoveProductImage();
	const setPrimary = useSetPrimaryProductImage();

	const [file, setFile] = useState<File | null>(null);
	const [alt, setAlt] = useState("");
	const [clientError, setClientError] = useState<string | null>(null);
	const [pendingRemove, setPendingRemove] = useState<AdminImage | null>(null);

	const ordered = [...images].sort(
		(left, right) => left.sortOrder - right.sortOrder,
	);
	const primary = ordered.find((image) => image.isPrimary) ?? ordered[0];
	const mutationError =
		upload.error ?? reorder.error ?? remove.error ?? setPrimary.error;
	const apiError = mutationError ? toApiErrorView(mutationError) : null;

	function handleUpload(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (!file) {
			setClientError("Choose an image first.");
			return;
		}
		const fileError = validateImageFile(file);
		if (fileError) {
			setClientError(fileError);
			return;
		}

		setClientError(null);
		upload.mutate(
			{ file, productId, alt: alt.trim() || undefined },
			{
				onSuccess: () => {
					setFile(null);
					setAlt("");
					if (fileInputRef.current) {
						fileInputRef.current.value = "";
					}
				},
			},
		);
	}

	function move(imageId: string, direction: -1 | 1) {
		const ids = ordered.map((image) => image.id);
		const index = ids.indexOf(imageId);
		const target = index + direction;
		if (index < 0 || target < 0 || target >= ids.length) {
			return;
		}
		[ids[index], ids[target]] = [ids[target], ids[index]];
		reorder.mutate({ productId, imageIds: ids });
	}

	return (
		<section aria-labelledby="images-heading" className="space-y-3">
			<div>
				<h2 id="images-heading" className="text-lg font-semibold">
					Images
				</h2>
				<p className="text-muted-foreground text-sm">
					JPEG, PNG or WebP up to 5 MB. The first image is the primary one.
				</p>
			</div>

			<form onSubmit={handleUpload} className="space-y-3 border p-3" noValidate>
				<div className="space-y-2">
					<Label htmlFor={fileInputId} className="text-sm">
						Image file
					</Label>
					<input
						ref={fileInputRef}
						id={fileInputId}
						type="file"
						accept={IMAGE_ACCEPT}
						disabled={upload.isPending}
						onChange={(event) => {
							setFile(event.target.files?.[0] ?? null);
							setClientError(null);
						}}
						className="file:border-border block min-h-11 w-full text-sm file:mr-3 file:min-h-9 file:border file:bg-transparent file:px-3 file:text-sm file:font-medium"
					/>
					{file ? (
						<p className="text-muted-foreground text-xs">
							{file.name} · {Math.ceil(file.size / 1024)} KB
						</p>
					) : null}
					{clientError ? (
						<p role="alert" className="text-destructive text-xs">
							{clientError}
						</p>
					) : null}
				</div>

				<div className="space-y-2">
					<Label htmlFor={altId} className="text-sm">
						Alt text (optional)
					</Label>
					<Input
						id={altId}
						value={alt}
						onChange={(event) => setAlt(event.target.value)}
						maxLength={200}
						disabled={upload.isPending}
						placeholder="Describe the garment for screen readers"
						className="h-11"
					/>
				</div>

				{upload.isPending ? (
					<div
						role="progressbar"
						aria-label="Uploading image"
						aria-valuetext="Uploading"
						className="bg-muted h-1 w-full overflow-hidden"
					>
						<div className="bg-primary h-full w-1/2 animate-pulse" />
					</div>
				) : null}

				<Button
					type="submit"
					className="min-h-11"
					disabled={upload.isPending || file === null}
				>
					{upload.isPending ? "Uploading…" : "Upload image"}
				</Button>
			</form>

			{apiError ? (
				<p
					role="alert"
					className="border-destructive/40 bg-destructive/5 text-destructive border p-3 text-sm"
				>
					{apiError.message}
				</p>
			) : null}

			{ordered.length === 0 ? (
				<p className="text-muted-foreground border p-4 text-sm">
					No images yet. Upload the first one; it becomes the primary image.
				</p>
			) : (
				<ol aria-label="Product images" className="space-y-2">
					{ordered.map((image, index) => {
						const isPrimary = primary?.id === image.id;
						return (
							<li key={image.id} className="border p-3">
								<div className="flex flex-col gap-3 sm:flex-row sm:items-start">
									{/* biome-ignore lint/performance/noImgElement: API-provided image URL. */}
									<img
										src={image.secureUrl}
										alt={image.altText ?? ""}
										className="h-24 w-20 border object-cover"
									/>
									<div className="min-w-0 flex-1">
										<div className="flex flex-wrap items-center gap-2">
											<span className="text-sm font-medium">
												Image {index + 1}
											</span>
											{isPrimary ? (
												<span className="border-primary/40 bg-primary/10 border px-2 py-0.5 text-xs font-medium">
													Primary
												</span>
											) : null}
										</div>
										<p className="text-muted-foreground mt-1 text-sm">
											{image.altText ?? "No alt text"}
										</p>
										<div className="mt-2 flex flex-wrap gap-2">
											<Button
												type="button"
												variant="outline"
												className="min-h-11"
												aria-label={`Move image ${index + 1} up`}
												disabled={index === 0 || reorder.isPending}
												onClick={() => move(image.id, -1)}
											>
												Move up
											</Button>
											<Button
												type="button"
												variant="outline"
												className="min-h-11"
												aria-label={`Move image ${index + 1} down`}
												disabled={
													index === ordered.length - 1 || reorder.isPending
												}
												onClick={() => move(image.id, 1)}
											>
												Move down
											</Button>
											<Button
												type="button"
												variant="outline"
												className="min-h-11"
												aria-label={`Set image ${index + 1} as primary`}
												disabled={isPrimary || setPrimary.isPending}
												onClick={() => setPrimary.mutate({ imageId: image.id })}
											>
												Set primary
											</Button>
											<Button
												type="button"
												variant="destructive"
												className="min-h-11"
												aria-label={`Remove image ${index + 1}`}
												disabled={remove.isPending}
												onClick={() => setPendingRemove(image)}
											>
												Remove
											</Button>
										</div>
									</div>
								</div>
							</li>
						);
					})}
				</ol>
			)}

			<ConfirmDialog
				open={pendingRemove !== null}
				title="Remove image?"
				description={
					pendingRemove?.altText
						? `"${pendingRemove.altText}" will be removed from this product.`
						: "This image will be removed from this product."
				}
				note="The image file is removed from the product. If it was primary, the next image becomes primary."
				confirmLabel="Remove"
				destructive
				isPending={remove.isPending}
				error={remove.error}
				onCancel={() => setPendingRemove(null)}
				onConfirm={() => {
					if (!pendingRemove) return;
					remove.mutate(
						{ imageId: pendingRemove.id },
						{ onSuccess: () => setPendingRemove(null) },
					);
				}}
			/>
		</section>
	);
}
