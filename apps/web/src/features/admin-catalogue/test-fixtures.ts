import { vi } from "vitest";

import type {
	AdminCategory,
	AdminImage,
	AdminOccasion,
	AdminProductDetail,
	AdminProductListItem,
	AdminVariant,
} from "./types";

export const categoryFixture: AdminCategory = {
	id: "cat-1",
	name: "Dresses",
	slug: "dresses",
	description: null,
	parentId: null,
	active: true,
	createdAt: "2026-12-01T09:00:00.000Z",
	updatedAt: "2026-12-01T09:00:00.000Z",
};

export const occasionFixture: AdminOccasion = {
	id: "occ-1",
	name: "Weddings",
	slug: "weddings",
	description: null,
	active: true,
	createdAt: "2026-12-01T09:00:00.000Z",
	updatedAt: "2026-12-01T09:00:00.000Z",
};

export const variantFixture: AdminVariant = {
	id: "var-1",
	productId: "prod-1",
	sku: "JC-DR-001-M-BLK",
	size: "M",
	colour: "Black",
	priceOverrideMinor: null,
	costMinor: 400_000,
	trackingMode: "QUANTITY",
	active: true,
	createdAt: "2026-12-01T09:00:00.000Z",
	updatedAt: "2026-12-01T09:00:00.000Z",
};

export const imageFixture = (
	overrides: Partial<AdminImage> = {},
): AdminImage => ({
	id: "img-1",
	productId: "prod-1",
	publicId: "products/img-1",
	secureUrl: "http://localhost:3000/media/img-1",
	altText: "Black wrap dress",
	sortOrder: 0,
	isPrimary: true,
	createdAt: "2026-12-01T09:00:00.000Z",
	updatedAt: "2026-12-01T09:00:00.000Z",
	...overrides,
});

export const productFixture = (
	overrides: Partial<AdminProductListItem> = {},
): AdminProductListItem => ({
	id: "prod-1",
	styleNumber: "JC-DR-001",
	slug: "chuka-wrap-dress",
	name: "Chuka Wrap Dress",
	description: "A flowing wrap dress.",
	categoryId: categoryFixture.id,
	basePriceMinor: 850_000,
	active: true,
	createdAt: "2026-12-01T09:00:00.000Z",
	updatedAt: "2026-12-01T09:00:00.000Z",
	category: categoryFixture,
	...overrides,
});

export const productDetailFixture = (
	overrides: Partial<AdminProductDetail> = {},
): AdminProductDetail => ({
	...productFixture(),
	variants: [variantFixture],
	images: [
		imageFixture(),
		imageFixture({
			id: "img-2",
			publicId: "products/img-2",
			secureUrl: "http://localhost:3000/media/img-2",
			altText: "Detail of the wrap",
			sortOrder: 1,
			isPrimary: false,
		}),
	],
	occasions: [occasionFixture],
	...overrides,
});

export function queryStub<T>(data: T) {
	return {
		data,
		isPending: false,
		isFetching: false,
		error: null as unknown,
		refetch: vi.fn(),
	};
}

export function pendingQueryStub() {
	return {
		data: undefined,
		isPending: true,
		isFetching: true,
		error: null as unknown,
		refetch: vi.fn(),
	};
}

export function errorQueryStub(error: unknown) {
	return {
		data: undefined,
		isPending: false,
		isFetching: false,
		error,
		refetch: vi.fn(),
	};
}

export function mutationStub() {
	return {
		mutate: vi.fn(),
		mutateAsync: vi.fn(),
		reset: vi.fn(),
		error: null as unknown,
		isPending: false,
	};
}
