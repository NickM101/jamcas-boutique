import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ImagesSection } from "./images-section";
import { imageFixture, mutationStub } from "./test-fixtures";

const hooks = vi.hoisted(() => ({
	useUploadProductImage: vi.fn(),
	useReorderProductImages: vi.fn(),
	useRemoveProductImage: vi.fn(),
	useSetPrimaryProductImage: vi.fn(),
}));

vi.mock("./use-admin-catalogue", () => hooks);

let upload: ReturnType<typeof mutationStub>;
let reorder: ReturnType<typeof mutationStub>;
let remove: ReturnType<typeof mutationStub>;
let setPrimary: ReturnType<typeof mutationStub>;

beforeEach(() => {
	vi.clearAllMocks();
	upload = mutationStub();
	reorder = mutationStub();
	remove = mutationStub();
	setPrimary = mutationStub();
	hooks.useUploadProductImage.mockReturnValue(upload);
	hooks.useReorderProductImages.mockReturnValue(reorder);
	hooks.useRemoveProductImage.mockReturnValue(remove);
	hooks.useSetPrimaryProductImage.mockReturnValue(setPrimary);
});

const twoImages = [
	imageFixture(),
	imageFixture({
		id: "img-2",
		publicId: "products/img-2",
		secureUrl: "http://localhost:3000/media/img-2",
		altText: "Detail of the wrap",
		sortOrder: 1,
		isPrimary: false,
	}),
];

describe("ImagesSection", () => {
	it("rejects a file that is not JPEG, PNG or WebP", async () => {
		const user = userEvent.setup();
		render(<ImagesSection productId="prod-1" images={[]} />);

		// userEvent respects the input's accept filter, so force a wrong type in.
		fireEvent.change(screen.getByLabelText("Image file"), {
			target: {
				files: [new File(["hello"], "notes.txt", { type: "text/plain" })],
			},
		});
		await user.click(screen.getByRole("button", { name: "Upload image" }));

		expect(
			screen.getByText("Choose a JPEG, PNG or WebP image."),
		).toBeInTheDocument();
		expect(upload.mutate).not.toHaveBeenCalled();
	});

	it("rejects an image over 5 MB", async () => {
		const user = userEvent.setup();
		render(<ImagesSection productId="prod-1" images={[]} />);

		const big = new File([new Uint8Array(5 * 1024 * 1024 + 1)], "big.png", {
			type: "image/png",
		});
		await user.upload(screen.getByLabelText("Image file"), big);
		await user.click(screen.getByRole("button", { name: "Upload image" }));

		expect(
			screen.getByText("Images must be 5 MB or smaller."),
		).toBeInTheDocument();
		expect(upload.mutate).not.toHaveBeenCalled();
	});

	it("uploads a valid image with alt text", async () => {
		const user = userEvent.setup();
		render(<ImagesSection productId="prod-1" images={[]} />);

		const file = new File(["image-bytes"], "dress.png", {
			type: "image/png",
		});
		await user.upload(screen.getByLabelText("Image file"), file);
		await user.type(
			screen.getByLabelText("Alt text (optional)"),
			"Black wrap dress",
		);
		await user.click(screen.getByRole("button", { name: "Upload image" }));

		expect(upload.mutate).toHaveBeenCalledWith(
			{ file, productId: "prod-1", alt: "Black wrap dress" },
			expect.objectContaining({ onSuccess: expect.any(Function) }),
		);
	});

	it("disables the form and shows progress while uploading", () => {
		upload.isPending = true;
		render(<ImagesSection productId="prod-1" images={[]} />);

		expect(
			screen.getByRole("progressbar", { name: "Uploading image" }),
		).toBeInTheDocument();
		expect(screen.getByLabelText("Image file")).toBeDisabled();
		expect(screen.getByRole("button", { name: "Uploading…" })).toBeDisabled();
	});

	it("shows exactly one primary badge even if the data has two primaries", () => {
		render(
			<ImagesSection
				productId="prod-1"
				images={[
					imageFixture({ isPrimary: true }),
					imageFixture({
						id: "img-2",
						sortOrder: 1,
						isPrimary: true,
					}),
				]}
			/>,
		);

		expect(screen.getAllByText("Primary")).toHaveLength(1);
	});

	it("reorders by moving an image up", async () => {
		const user = userEvent.setup();
		render(<ImagesSection productId="prod-1" images={twoImages} />);

		await user.click(screen.getByRole("button", { name: "Move image 2 up" }));

		expect(reorder.mutate).toHaveBeenCalledWith({
			productId: "prod-1",
			imageIds: ["img-2", "img-1"],
		});
	});

	it("sets another image as primary", async () => {
		const user = userEvent.setup();
		render(<ImagesSection productId="prod-1" images={twoImages} />);

		await user.click(
			screen.getByRole("button", { name: "Set image 2 as primary" }),
		);

		expect(setPrimary.mutate).toHaveBeenCalledWith({ imageId: "img-2" });
	});

	it("confirms before removing an image", async () => {
		const user = userEvent.setup();
		render(<ImagesSection productId="prod-1" images={twoImages} />);

		await user.click(screen.getByRole("button", { name: "Remove image 1" }));
		const dialog = screen.getByRole("dialog", { name: "Remove image?" });
		await user.click(within(dialog).getByRole("button", { name: "Remove" }));

		expect(remove.mutate).toHaveBeenCalledWith(
			{ imageId: "img-1" },
			expect.objectContaining({ onSuccess: expect.any(Function) }),
		);
	});

	it("shows the upload error from the API", () => {
		upload.error = Object.assign(new Error("Images must be at most 5 MB"), {
			data: { code: "BAD_REQUEST" },
		});
		render(<ImagesSection productId="prod-1" images={[]} />);

		expect(screen.getByRole("alert")).toHaveTextContent(
			"Images must be at most 5 MB",
		);
	});
});
