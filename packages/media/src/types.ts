export type MediaFile = {
	/** Raw file bytes. */
	data: Uint8Array;
	/** Original filename, used for extension and readability. */
	filename: string;
	/** MIME type of the uploaded file. */
	contentType: string;
};

export type StoredMedia = {
	/** Provider identifier stored in the database (Cloudinary public_id or local filename). */
	publicId: string;
	/** Public URL the browser can load. */
	url: string;
};

/**
 * Provider-agnostic media storage. Implementations live behind this interface
 * so development and tests never depend on a cloud provider.
 */
export interface MediaStorage {
	upload(file: MediaFile): Promise<StoredMedia>;
	delete(publicId: string): Promise<void>;
}
