import { createAuth } from "@jamcas-boutique/auth";
import { createDb } from "@jamcas-boutique/db";
import { createMediaStorage } from "@jamcas-boutique/media";

import { ENV } from "./env.server";

export const db = createDb(ENV);
export const auth = createAuth(ENV, db);

const cloudinaryConfig =
	ENV.CLOUDINARY_CLOUD_NAME &&
	ENV.CLOUDINARY_API_KEY &&
	ENV.CLOUDINARY_API_SECRET
		? {
				driver: "cloudinary" as const,
				cloudName: ENV.CLOUDINARY_CLOUD_NAME,
				apiKey: ENV.CLOUDINARY_API_KEY,
				apiSecret: ENV.CLOUDINARY_API_SECRET,
				folder: "jamcas-boutique",
			}
		: null;

if (ENV.NODE_ENV === "production" && !cloudinaryConfig) {
	throw new Error(
		"Cloudinary credentials are required in production; local media storage is development-only.",
	);
}

export const media = createMediaStorage(
	cloudinaryConfig ?? {
		driver: "local",
		directory: ".devmedia",
		publicBaseUrl: ENV.BETTER_AUTH_URL,
	},
);
