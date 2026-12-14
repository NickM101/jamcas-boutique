import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

import { ReserveSection } from "./reserve-section";

const { useSession } = vi.hoisted(() => ({ useSession: vi.fn() }));

vi.mock("@/lib/auth-client", () => ({
	authClient: { useSession },
}));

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

vi.mock("next/navigation", () => ({
	usePathname: () => "/products/JC-100",
}));

const variant = {
	id: "v1",
	sku: "JB-DR-001-S-EMR",
	size: "S",
	colour: "Emerald",
	available: 3,
};

describe("ReserveSection", () => {
	it("sends signed-out customers to the login page", () => {
		useSession.mockReturnValue({ data: null, isPending: false });

		render(
			<ReserveSection
				branchId="b1"
				branchName="Chuka Main"
				variant={variant}
			/>,
		);

		expect(
			screen.getByRole("link", { name: "Sign in to reserve" }),
		).toHaveAttribute("href", "/login?redirect=%2Fproducts%2FJC-100");
	});

	it("waits for the session before showing a booking control", () => {
		useSession.mockReturnValue({ data: null, isPending: true });

		render(
			<ReserveSection
				branchId="b1"
				branchName="Chuka Main"
				variant={variant}
			/>,
		);

		expect(
			screen.queryByRole("link", { name: "Sign in to reserve" }),
		).toBeNull();
		expect(
			screen.queryByRole("button", { name: "Reserve fitting" }),
		).toBeNull();
	});
});
