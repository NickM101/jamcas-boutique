import {
	type CloudinaryMediaConfig,
	CloudinaryMediaStorage,
} from "./cloudinary";
import { type LocalMediaConfig, LocalMediaStorage } from "./local";
import type { MediaStorage } from "./types";

export type MediaStorageConfig =
	| ({ driver: "local" } & LocalMediaConfig)
	| ({ driver: "cloudinary" } & CloudinaryMediaConfig);

export function createMediaStorage(config: MediaStorageConfig): MediaStorage {
	switch (config.driver) {
		case "local":
			return new LocalMediaStorage(config);
		case "cloudinary":
			return new CloudinaryMediaStorage(config);
	}
}

export type { CloudinaryMediaConfig } from "./cloudinary";
export { CloudinaryMediaStorage } from "./cloudinary";
export type { LocalMediaConfig } from "./local";
export { LocalMediaStorage } from "./local";
export type { MediaFile, MediaStorage, StoredMedia } from "./types";
