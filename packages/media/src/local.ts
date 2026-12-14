import { randomUUID } from "node:crypto";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import { join, normalize, sep } from "node:path";

import type { MediaFile, MediaStorage, StoredMedia } from "./types";

const UNSAFE_CHARACTERS = /[^a-zA-Z0-9._-]+/g;

export type LocalMediaConfig = {
	/** Directory files are written to (e.g. `.devmedia`). */
	directory: string;
	/** Origin the API is reachable at, used to build public URLs. */
	publicBaseUrl: string;
};

/**
 * Development/test storage that writes files to the local disk.
 * The API serves them from /media/:name.
 */
export class LocalMediaStorage implements MediaStorage {
	constructor(private readonly config: LocalMediaConfig) {}

	async upload(file: MediaFile): Promise<StoredMedia> {
		const safeName =
			file.filename
				.replace(UNSAFE_CHARACTERS, "-")
				.replace(/^[.-]+/, "")
				.replace(/[.-]+$/, "") || "file";
		const publicId = `${randomUUID()}-${safeName}`;
		await mkdir(this.config.directory, { recursive: true });
		await writeFile(join(this.config.directory, publicId), file.data);
		return {
			publicId,
			url: `${this.config.publicBaseUrl.replace(/\/$/, "")}/media/${encodeURIComponent(publicId)}`,
		};
	}

	async delete(publicId: string): Promise<void> {
		const path = this.resolve(publicId);
		if (!path) return;
		await unlink(path).catch(() => {});
	}

	/** Map a public id to a file path, rejecting traversal outside the media directory. */
	resolve(publicId: string): string | null {
		const root = normalize(this.config.directory);
		const path = normalize(join(root, publicId));
		if (!path.startsWith(root + sep)) return null;
		return path;
	}
}
