import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { CatalogueToolbar } from "./catalogue-toolbar";

const value = { search: "", occasion: "", category: "" };

describe("CatalogueToolbar sort", () => {
	it("shows the current sort in the shadcn select trigger", () => {
		render(
			<CatalogueToolbar value={value} onChange={vi.fn()} onClear={vi.fn()} />,
		);

		const trigger = screen.getByRole("combobox", { name: "Sort" });
		expect(trigger).toHaveTextContent("Featured");
		expect(trigger.tagName).toBe("BUTTON");
	});

	it("reports the chosen sort when an option is selected", async () => {
		const user = userEvent.setup();
		const onChange = vi.fn();
		render(
			<CatalogueToolbar value={value} onChange={onChange} onClear={vi.fn()} />,
		);

		await user.click(screen.getByRole("combobox", { name: "Sort" }));
		await user.click(
			await screen.findByRole("option", { name: "Price: low to high" }),
		);

		expect(onChange).toHaveBeenCalledWith({
			...value,
			sort: "price-asc",
		});
	});

	it("reflects an unknown sort value as the default", () => {
		render(
			<CatalogueToolbar
				value={{ ...value, sort: "not-a-sort" }}
				onChange={vi.fn()}
				onClear={vi.fn()}
			/>,
		);

		expect(screen.getByRole("combobox", { name: "Sort" })).toHaveTextContent(
			"Featured",
		);
	});
});
