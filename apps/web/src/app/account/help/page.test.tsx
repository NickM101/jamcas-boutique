import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

import AccountHelpPage from "./page";

vi.mock("next/link", () => ({
	default: ({
		href,
		children,
		...props
	}: { href: unknown; children: ReactNode } & Record<string, unknown>) => (
		<a href={typeof href === "string" ? href : "#"} {...props}>
			{children}
		</a>
	),
}));

describe("AccountHelpPage", () => {
	it("offers direct contact options with the boutique details", () => {
		render(<AccountHelpPage />);

		expect(screen.getByRole("heading", { name: "Help" })).toBeInTheDocument();
		expect(screen.getByRole("link", { name: /WhatsApp us/ })).toHaveAttribute(
			"href",
			"https://wa.me/254701620999",
		);
		expect(
			screen.getByRole("link", { name: /\+254 701 620 999/ }),
		).toHaveAttribute("href", "tel:+254701620999");
		expect(
			screen.getByText(/Chuka Town, opposite Co-op Bank/),
		).toBeInTheDocument();
		expect(screen.getByTestId("empty-illustration-help")).toBeInTheDocument();
	});

	it("links to every account section and policy page", () => {
		render(<AccountHelpPage />);

		for (const [name, href] of [
			["My purchases", "/account/orders"],
			["My reservations", "/account/reservations"],
			["My returns", "/account/returns"],
			["Notifications", "/account/notifications"],
			["Loyalty points", "/account/loyalty"],
			["My measurements", "/account/measurements"],
			["Returns and exchanges", "/returns"],
			["Paying with Paystack", "/payments"],
			["Terms of service", "/terms"],
			["Privacy policy", "/privacy"],
		] as const) {
			expect(
				screen.getByRole("link", { name: new RegExp(name) }),
			).toHaveAttribute("href", href);
		}
	});

	it("answers common questions in expandable sections", () => {
		render(<AccountHelpPage />);

		expect(
			screen.getByRole("heading", { name: "Common questions" }),
		).toBeInTheDocument();
		expect(
			screen.getByText("How do I collect an online purchase?"),
		).toBeInTheDocument();
		expect(
			screen.getByText("How does the priority fitting fee work?"),
		).toBeInTheDocument();
	});
});
