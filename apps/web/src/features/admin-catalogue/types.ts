/** Wire types for the admin catalogue API (dates arrive as ISO strings). */

export type AdminCategory = {
	id: string;
	name: string;
	slug: string;
	description: string | null;
	parentId: string | null;
	active: boolean;
	createdAt: string;
	updatedAt: string;
};

export type AdminOccasion = {
	id: string;
	name: string;
	slug: string;
	description: string | null;
	active: boolean;
	createdAt: string;
	updatedAt: string;
};

export type TrackingMode = "QUANTITY" | "SERIALIZED";

export type AdminVariant = {
	id: string;
	productId: string;
	sku: string;
	size: string | null;
	colour: string | null;
	priceOverrideMinor: number | null;
	costMinor: number | null;
	trackingMode: TrackingMode;
	active: boolean;
	createdAt: string;
	updatedAt: string;
};

export type AdminImage = {
	id: string;
	productId: string;
	publicId: string;
	secureUrl: string;
	altText: string | null;
	sortOrder: number;
	isPrimary: boolean;
	createdAt: string;
	updatedAt: string;
};

export type AdminProductListItem = {
	id: string;
	styleNumber: string;
	slug: string;
	name: string;
	description: string | null;
	categoryId: string;
	basePriceMinor: number;
	active: boolean;
	createdAt: string;
	updatedAt: string;
	category: AdminCategory;
};

export type AdminProductDetail = AdminProductListItem & {
	variants: AdminVariant[];
	images: AdminImage[];
	occasions: AdminOccasion[];
};

export type AdminProductList = {
	items: AdminProductListItem[];
	total: number;
};

export type ProductListFilters = {
	search?: string;
	active?: boolean;
	limit: number;
	offset: number;
};

export type ProductFormInput = {
	styleNumber: string;
	slug?: string;
	name: string;
	description: string | null;
	categoryId: string;
	basePriceMinor: number;
	occasionIds: string[];
	active?: boolean;
};

export type VariantFormValues = {
	sku: string;
	size: string | null;
	colour: string | null;
	priceOverrideMinor: number | null;
	costMinor: number | null;
};

export type CategoryFormValues = {
	name: string;
	slug: string;
	description: string | null;
	parentId: string | null;
};

export type OccasionFormValues = {
	name: string;
	slug: string;
	description: string | null;
};
