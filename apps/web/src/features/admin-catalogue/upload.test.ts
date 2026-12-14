import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { imageFixture } from "./test-fixtures";
import { UploadError, uploadProductImage } from "./upload";

const fetchMock = vi.fn();

beforeEach(() => {
	process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:3000";
	vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
	fetchMock.mockReset();
	vi.unstubAllGlobals();
});

const file = new File(["image-bytes"], "dress.png", { type: "image/png" });

describe("uploadProductImage", () => {
	it("posts multipart form data with credentials and returns the saved image", async () => {
		const image = imageFixture();
		fetchMock.mockResolvedValue({
			ok: true,
			status: 201,
			json: async () => image,
		});

		const result = await uploadProductImage({
			file,
			productId: "prod-1",
			alt: "Black wrap dress",
		});

		expect(result).toEqual(image);
		expect(fetchMock).toHaveBeenCalledTimes(1);
		const [url, options] = fetchMock.mock.calls[0] as [string, RequestInit];
		expect(url).toBe("http://localhost:3000/media/upload");
		expect(options.method).toBe("POST");
		expect(options.credentials).toBe("include");
		const body = options.body as FormData;
		expect(body.get("productId")).toBe("prod-1");
		expect(body.get("alt")).toBe("Black wrap dress");
		expect(body.get("file")).toBe(file);
	});

	it("omits blank alt text", async () => {
		fetchMock.mockResolvedValue({
			ok: true,
			status: 201,
			json: async () => imageFixture(),
		});

		await uploadProductImage({ file, productId: "prod-1", alt: "  " });

		const [, options] = fetchMock.mock.calls[0] as [string, RequestInit];
		expect((options.body as FormData).get("alt")).toBeNull();
	});

	it("turns a 403 response into a FORBIDDEN upload error", async () => {
		fetchMock.mockResolvedValue({
			ok: false,
			status: 403,
			json: async () => ({
				error: "You do not have permission for this action",
			}),
		});

		await expect(
			uploadProductImage({ file, productId: "prod-1" }),
		).rejects.toMatchObject({
			name: "UploadError",
			code: "FORBIDDEN",
			message: "You do not have permission for this action",
		});
	});

	it("falls back to a status message when the error body is not JSON", async () => {
		fetchMock.mockResolvedValue({
			ok: false,
			status: 500,
			json: async () => {
				throw new Error("not json");
			},
		});

		await expect(
			uploadProductImage({ file, productId: "prod-1" }),
		).rejects.toEqual(
			expect.objectContaining({
				code: "BAD_REQUEST",
				message: "Upload failed (500).",
			}),
		);
	});

	it("rejects when the server URL is not configured", async () => {
		process.env.NEXT_PUBLIC_SERVER_URL = "";

		await expect(
			uploadProductImage({ file, productId: "prod-1" }),
		).rejects.toBeInstanceOf(UploadError);
		expect(fetchMock).not.toHaveBeenCalled();
	});
});
