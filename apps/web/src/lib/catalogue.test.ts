import { describe, expect, it } from "vitest";

import { pickVariantForSelection } from "./catalogue";

type Variant = { id: string; size: string | null; colour: string | null };

const variants: Variant[] = [
	{ id: "s-black", size: "S", colour: "Black" },
	{ id: "s-navy", size: "S", colour: "Navy" },
	{ id: "m-black", size: "M", colour: "Black" },
];

describe("pickVariantForSelection", () => {
	it("keeps the colour when the new size has that combination", () => {
		const next = pickVariantForSelection(variants, variants[0], {
			type: "size",
			value: "M",
		});
		expect(next?.id).toBe("m-black");
	});

	it("falls back to another colour when the combination is missing", () => {
		const next = pickVariantForSelection(variants, variants[2], {
			type: "size",
			value: "S",
		});
		expect(next?.id).toBe("s-black");
	});

	it("keeps the size when the new colour has that combination", () => {
		const next = pickVariantForSelection(variants, variants[0], {
			type: "colour",
			value: "Navy",
		});
		expect(next?.id).toBe("s-navy");
	});

	it("falls back to another size when the colour only exists elsewhere", () => {
		const next = pickVariantForSelection(variants, variants[1], {
			type: "colour",
			value: "Black",
		});
		expect(next?.id).toBe("s-black");
	});

	it("keeps the current variant when nothing matches", () => {
		const next = pickVariantForSelection(variants, variants[0], {
			type: "size",
			value: "XL",
		});
		expect(next?.id).toBe("s-black");
	});
});
