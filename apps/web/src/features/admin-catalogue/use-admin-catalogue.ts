"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useTRPC } from "@/utils/trpc";

import type { ProductListFilters } from "./types";
import { type UploadImageInput, uploadProductImage } from "./upload";

/* ------------------------------------------------------------------ */
/* Queries                                                             */
/* ------------------------------------------------------------------ */

export function useAdminProducts(filters: ProductListFilters) {
	const trpc = useTRPC();
	return useQuery(trpc.admin.products.list.queryOptions(filters));
}

export function useAdminProduct(productId: string | undefined) {
	const trpc = useTRPC();
	return useQuery({
		...trpc.admin.products.get.queryOptions({ productId: productId ?? "" }),
		enabled: Boolean(productId),
	});
}

export function useAdminCategories() {
	const trpc = useTRPC();
	return useQuery(trpc.admin.categories.list.queryOptions());
}

export function useAdminOccasions() {
	const trpc = useTRPC();
	return useQuery(trpc.admin.occasions.list.queryOptions());
}

/* ------------------------------------------------------------------ */
/* Product mutations                                                   */
/* ------------------------------------------------------------------ */

function useInvalidateProducts() {
	const trpc = useTRPC();
	const queryClient = useQueryClient();
	return async () => {
		await queryClient.invalidateQueries({
			queryKey: trpc.admin.products.pathKey(),
		});
	};
}

/** Unit receipts and write-offs change both the unit list and stock levels. */
function useInvalidateUnits() {
	const trpc = useTRPC();
	const queryClient = useQueryClient();
	return async () => {
		await Promise.all([
			queryClient.invalidateQueries({ queryKey: trpc.admin.units.pathKey() }),
			queryClient.invalidateQueries({ queryKey: trpc.inventory.pathKey() }),
		]);
	};
}

export function useCreateProduct() {
	const trpc = useTRPC();
	const invalidate = useInvalidateProducts();
	return useMutation(
		trpc.admin.products.create.mutationOptions({
			onSuccess: invalidate,
		}),
	);
}

export function useUpdateProduct() {
	const trpc = useTRPC();
	const invalidate = useInvalidateProducts();
	return useMutation(
		trpc.admin.products.update.mutationOptions({
			onSuccess: invalidate,
		}),
	);
}

export function useSetProductActive() {
	const trpc = useTRPC();
	const invalidate = useInvalidateProducts();
	return useMutation(
		trpc.admin.products.setActive.mutationOptions({
			onSuccess: invalidate,
		}),
	);
}

/* ------------------------------------------------------------------ */
/* Variant mutations                                                   */
/* ------------------------------------------------------------------ */

export function useCreateVariant() {
	const trpc = useTRPC();
	const invalidate = useInvalidateProducts();
	return useMutation(
		trpc.admin.products.variants.create.mutationOptions({
			onSuccess: invalidate,
		}),
	);
}

export function useUpdateVariant() {
	const trpc = useTRPC();
	const invalidate = useInvalidateProducts();
	return useMutation(
		trpc.admin.products.variants.update.mutationOptions({
			onSuccess: invalidate,
		}),
	);
}

export function useSetVariantActive() {
	const trpc = useTRPC();
	const invalidate = useInvalidateProducts();
	return useMutation(
		trpc.admin.products.variants.setActive.mutationOptions({
			onSuccess: invalidate,
		}),
	);
}

/** U-004: OWNER/MANAGER switch between quantity and serialized tracking. */
export function useSetVariantTrackingMode() {
	const trpc = useTRPC();
	const invalidate = useInvalidateProducts();
	return useMutation(
		trpc.admin.variants.setTrackingMode.mutationOptions({
			onSuccess: invalidate,
		}),
	);
}

/** Units of one SERIALIZED variant, newest receipt first. */
export function useVariantUnits(variantId: string | null) {
	const trpc = useTRPC();
	return useQuery({
		...trpc.admin.units.list.queryOptions({
			variantId: variantId ?? "",
			limit: 100,
			offset: 0,
		}),
		enabled: Boolean(variantId),
	});
}

/** Receive one or more physical units for a serialized variant. */
export function useReceiveUnits() {
	const trpc = useTRPC();
	const invalidateProducts = useInvalidateProducts();
	const invalidateUnits = useInvalidateUnits();
	return useMutation(
		trpc.admin.units.receive.mutationOptions({
			onSuccess: async () => {
				await Promise.all([invalidateProducts(), invalidateUnits()]);
			},
		}),
	);
}

/** Write off an in-stock unit as damaged. */
export function useDamageUnit() {
	const trpc = useTRPC();
	const invalidateProducts = useInvalidateProducts();
	const invalidateUnits = useInvalidateUnits();
	return useMutation(
		trpc.admin.units.damage.mutationOptions({
			onSuccess: async () => {
				await Promise.all([invalidateProducts(), invalidateUnits()]);
			},
		}),
	);
}

/** Active branches, used when receiving units into a branch. */
export function useCatalogueBranches() {
	const trpc = useTRPC();
	return useQuery(trpc.catalogue.listBranches.queryOptions());
}

/** Signed-in roles; only OWNER/MANAGER may change tracking mode. */
export function useCatalogueAccount() {
	const trpc = useTRPC();
	return useQuery(trpc.account.me.queryOptions());
}

/* ------------------------------------------------------------------ */
/* Image mutations                                                     */
/* ------------------------------------------------------------------ */

export function useUploadProductImage() {
	const invalidate = useInvalidateProducts();
	return useMutation({
		mutationFn: (input: UploadImageInput) => uploadProductImage(input),
		onSuccess: invalidate,
	});
}

export function useReorderProductImages() {
	const trpc = useTRPC();
	const invalidate = useInvalidateProducts();
	return useMutation(
		trpc.admin.images.reorder.mutationOptions({
			onSuccess: invalidate,
		}),
	);
}

export function useRemoveProductImage() {
	const trpc = useTRPC();
	const invalidate = useInvalidateProducts();
	return useMutation(
		trpc.admin.images.remove.mutationOptions({
			onSuccess: invalidate,
		}),
	);
}

export function useSetPrimaryProductImage() {
	const trpc = useTRPC();
	const invalidate = useInvalidateProducts();
	return useMutation(
		trpc.admin.images.setPrimary.mutationOptions({
			onSuccess: invalidate,
		}),
	);
}

/* ------------------------------------------------------------------ */
/* Taxonomy mutations                                                  */
/* ------------------------------------------------------------------ */

export function useCreateCategory() {
	const trpc = useTRPC();
	const queryClient = useQueryClient();
	return useMutation(
		trpc.admin.categories.create.mutationOptions({
			onSuccess: async () => {
				await queryClient.invalidateQueries({
					queryKey: trpc.admin.categories.pathKey(),
				});
			},
		}),
	);
}

export function useUpdateCategory() {
	const trpc = useTRPC();
	const queryClient = useQueryClient();
	return useMutation(
		trpc.admin.categories.update.mutationOptions({
			onSuccess: async () => {
				await queryClient.invalidateQueries({
					queryKey: trpc.admin.categories.pathKey(),
				});
			},
		}),
	);
}

export function useSetCategoryActive() {
	const trpc = useTRPC();
	const queryClient = useQueryClient();
	return useMutation(
		trpc.admin.categories.setActive.mutationOptions({
			onSuccess: async () => {
				await queryClient.invalidateQueries({
					queryKey: trpc.admin.categories.pathKey(),
				});
			},
		}),
	);
}

export function useCreateOccasion() {
	const trpc = useTRPC();
	const queryClient = useQueryClient();
	return useMutation(
		trpc.admin.occasions.create.mutationOptions({
			onSuccess: async () => {
				await queryClient.invalidateQueries({
					queryKey: trpc.admin.occasions.pathKey(),
				});
			},
		}),
	);
}

export function useUpdateOccasion() {
	const trpc = useTRPC();
	const queryClient = useQueryClient();
	return useMutation(
		trpc.admin.occasions.update.mutationOptions({
			onSuccess: async () => {
				await queryClient.invalidateQueries({
					queryKey: trpc.admin.occasions.pathKey(),
				});
			},
		}),
	);
}

export function useSetOccasionActive() {
	const trpc = useTRPC();
	const queryClient = useQueryClient();
	return useMutation(
		trpc.admin.occasions.setActive.mutationOptions({
			onSuccess: async () => {
				await queryClient.invalidateQueries({
					queryKey: trpc.admin.occasions.pathKey(),
				});
			},
		}),
	);
}
