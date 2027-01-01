import { describe, expect, it } from "vitest";

import { colourSwatch } from "./colour";

describe("colourSwatch", () => {
	it("maps a known colour case-insensitively", () => {
		expect(colourSwatch("Emerald")).toBe("#146b4b");
		expect(colourSwatch("  NAVY ")).toBe("#1e293b");
	});

	it("finds a known colour inside a longer name", () => {
		expect(colourSwatch("Emerald Green")).toBe("#146b4b");
	});

	it("falls back to a neutral colour for unknown names", () => {
		expect(colourSwatch("Mystery shade")).toBe("#a8a29e");
	});
});
