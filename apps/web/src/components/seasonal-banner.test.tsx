import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { SeasonalBanner } from "./seasonal-banner";

describe("SeasonalBanner", () => {
	it("shows the holiday message", () => {
		render(<SeasonalBanner />);

		expect(screen.getByText(/Merry Christmas/)).toHaveTextContent(
			"Merry Christmas & Happy New Year",
		);
	});

	it("hides the decorative illustrations from assistive tech", () => {
		const { container } = render(<SeasonalBanner />);
		const illustrations = container.querySelectorAll("svg");

		expect(illustrations.length).toBeGreaterThan(0);
		for (const illustration of illustrations) {
			expect(illustration).toHaveAttribute("aria-hidden", "true");
		}
	});
});
