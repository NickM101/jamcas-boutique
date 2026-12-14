import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { CatalogueFilters } from "./catalogue-filters";

const occasions = [
	{ slug: "wedding", name: "Wedding" },
	{ slug: "church", name: "Church" },
];

const categories = [
	{ slug: "dresses", name: "Dresses" },
	{ slug: "tops", name: "Tops" },
];

describe("CatalogueFilters", () => {
	it("submits a trimmed search term", async () => {
		const user = userEvent.setup();
		const onChange = vi.fn();
		render(
			<CatalogueFilters
				value={{ search: "", occasion: "", category: "" }}
				onChange={onChange}
			/>,
		);

		await user.type(
			screen.getByRole("searchbox", { name: "Search the catalogue" }),
			"  Aurora  ",
		);
		await user.click(screen.getByRole("button", { name: "Search" }));

		expect(onChange).toHaveBeenCalledWith({
			search: "Aurora",
			occasion: "",
			category: "",
		});
	});

	it("toggles an occasion chip and marks it pressed", async () => {
		const user = userEvent.setup();
		const onChange = vi.fn();
		render(
			<CatalogueFilters
				value={{ search: "", occasion: "", category: "" }}
				occasions={occasions}
				onChange={onChange}
			/>,
		);

		await user.click(screen.getByRole("button", { name: "Wedding" }));

		expect(onChange).toHaveBeenCalledWith({
			search: "",
			occasion: "wedding",
			category: "",
		});
	});

	it("marks the active occasion and clears it when clicked again", async () => {
		const user = userEvent.setup();
		const onChange = vi.fn();
		render(
			<CatalogueFilters
				value={{ search: "", occasion: "wedding", category: "" }}
				occasions={occasions}
				onChange={onChange}
			/>,
		);

		expect(screen.getByRole("button", { name: "Wedding" })).toHaveAttribute(
			"aria-pressed",
			"true",
		);

		await user.click(screen.getByRole("button", { name: "Wedding" }));

		expect(onChange).toHaveBeenCalledWith({
			search: "",
			occasion: "",
			category: "",
		});
	});

	it("changes the category filter", async () => {
		const user = userEvent.setup();
		const onChange = vi.fn();
		render(
			<CatalogueFilters
				value={{ search: "", occasion: "", category: "" }}
				categories={categories}
				onChange={onChange}
			/>,
		);

		await user.selectOptions(
			screen.getByRole("combobox", { name: "Category" }),
			"tops",
		);

		expect(onChange).toHaveBeenCalledWith({
			search: "",
			occasion: "",
			category: "tops",
		});
	});

	it("offers a clear action only when a filter is active", async () => {
		const user = userEvent.setup();
		const onClear = vi.fn();
		const { rerender } = render(
			<CatalogueFilters
				value={{ search: "", occasion: "", category: "" }}
				onChange={vi.fn()}
				onClear={onClear}
			/>,
		);

		expect(
			screen.queryByRole("button", { name: "Clear filters" }),
		).not.toBeInTheDocument();

		rerender(
			<CatalogueFilters
				value={{ search: "Aurora", occasion: "", category: "" }}
				onChange={vi.fn()}
				onClear={onClear}
			/>,
		);
		await user.click(screen.getByRole("button", { name: "Clear filters" }));

		expect(onClear).toHaveBeenCalledOnce();
	});
});
