import { v2 as cloudinary } from "cloudinary";

import type { MediaFile, MediaStorage, StoredMedia } from "./types";

export type CloudinaryMediaConfig = {
	cloudName: string;
	apiKey: string;
	apiSecret: string;
	/** Optional folder prefix for uploaded assets. */
	folder?: string;
};

/**
 * Cloudinary-backed storage for deployed environments.
 * Uploads are signed server-side; only public_id and secure_url are persisted.
 */
export class CloudinaryMediaStorage implements MediaStorage {
	constructor(private readonly config: CloudinaryMediaConfig) {
		cloudinary.config({
			cloud_name: config.cloudName,
			api_key: config.apiKey,
			api_secret: config.apiSecret,
			secure: true,
		});
	}

	upload(file: MediaFile): Promise<StoredMedia> {
		return new Promise((resolve, reject) => {
			const upload = cloudinary.uploader.upload_stream(
				{
					folder: this.config.folder,
					resource_type: "image",
					use_filename: true,
					unique_filename: true,
				},
				(error, result) => {
					if (error || !result) {
						reject(new Error(error?.message ?? "Cloudinary upload failed"));
						return;
					}
					resolve({ publicId: result.public_id, url: result.secure_url });
				},
			);
			upload.end(file.data);
		});
	}

	async delete(publicId: string): Promise<void> {
		await cloudinary.uploader.destroy(publicId);
	}
}
