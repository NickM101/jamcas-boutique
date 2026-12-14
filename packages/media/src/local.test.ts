import { afterEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { LocalMediaStorage } from "./local";

const directories: string[] = [];

async function makeStorage() {
	const directory = await mkdtemp(join(tmpdir(), "jamcas-media-"));
	directories.push(directory);
	return new LocalMediaStorage({
		directory,
		publicBaseUrl: "http://localhost:3000",
	});
}

afterEach(async () => {
	await Promise.all(
		directories
			.splice(0)
			.map((directory) => rm(directory, { recursive: true })),
	);
});

describe("LocalMediaStorage", () => {
	test("uploads a file and returns a public URL", async () => {
		const storage = await makeStorage();
		const stored = await storage.upload({
			data: new TextEncoder().encode("hello"),
			filename: "photo.png",
			contentType: "image/png",
		});

		expect(stored.publicId).toEndWith("-photo.png");
		expect(stored.url).toBe(`http://localhost:3000/media/${stored.publicId}`);
		const path = storage.resolve(stored.publicId);
		expect(path).not.toBeNull();
		if (!path) throw new Error("expected a resolved media path");
		expect(await Bun.file(path).text()).toBe("hello");
	});

	test("sanitises unsafe filenames", async () => {
		const storage = await makeStorage();
		const stored = await storage.upload({
			data: new Uint8Array([1, 2, 3]),
			filename: "../evil name?.png",
			contentType: "image/png",
		});

		expect(stored.publicId).not.toInclude("..");
		expect(stored.publicId).not.toInclude(" ");
	});

	test("rejects path traversal when resolving", async () => {
		const storage = await makeStorage();
		expect(storage.resolve("../../etc/passwd")).toBeNull();
		expect(storage.resolve("nested/../../escape")).toBeNull();
	});

	test("deletes uploaded files", async () => {
		const storage = await makeStorage();
		const stored = await storage.upload({
			data: new TextEncoder().encode("bye"),
			filename: "gone.txt",
			contentType: "text/plain",
		});
		const path = storage.resolve(stored.publicId);
		if (!path) throw new Error("expected a resolved media path");

		await storage.delete(stored.publicId);
		expect(await Bun.file(path).exists()).toBe(false);
	});
});
