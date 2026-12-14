import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AdminLanding } from "./admin-landing";
import { accountWith, ownerAccount, queryStub } from "./test-helpers";

const hooks = vi.hoisted(() => ({
	useAdminAccount: vi.fn(),
}));

vi.mock("./use-admin-ops", () => hooks);

vi.mock("next/link", () => ({
	default: ({
		href,
		children,
		...props
	}: { href: unknown; children: React.ReactNode } & Record<
		string,
		unknown
	>) => (
		<a href={typeof href === "string" ? href : "#"} {...props}>
			{children}
		</a>
	),
}));

describe("AdminLanding", () => {
	beforeEach(() => {
		hooks.useAdminAccount.mockReset();
	});

	it("shows every admin section to an owner", () => {
		hooks.useAdminAccount.mockReturnValue(queryStub(ownerAccount()));

		render(<AdminLanding />);

		for (const title of [
			"Catalogue",
			"Taxonomy",
			"Branches",
			"Loyalty",
			"Users",
			"Customers",
			"Reports",
			"Audit log",
		]) {
			expect(
				screen.getByRole("link", { name: `Open ${title}` }),
			).toBeInTheDocument();
		}
	});

	it("limits sections to the roles a manager may use", () => {
		hooks.useAdminAccount.mockReturnValue(
			queryStub(
				accountWith({
					role: "MANAGER",
					branchId: "b1",
					branchName: "Chuka Main",
				}),
			),
		);

		render(<AdminLanding />);

		expect(
			screen.getByRole("link", { name: "Open Customers" }),
		).toBeInTheDocument();
		expect(
			screen.getByRole("link", { name: "Open Reports" }),
		).toBeInTheDocument();
		expect(screen.queryByRole("link", { name: "Open Users" })).toBeNull();
		expect(screen.queryByRole("link", { name: "Open Loyalty" })).toBeNull();
		expect(screen.queryByRole("link", { name: "Open Audit log" })).toBeNull();
	});

	it("keeps inventory staff to the catalogue sections", () => {
		hooks.useAdminAccount.mockReturnValue(
			queryStub(
				accountWith({
					role: "INVENTORY",
					branchId: "b1",
					branchName: "Chuka Main",
				}),
			),
		);

		render(<AdminLanding />);

		expect(
			screen.getByRole("link", { name: "Open Catalogue" }),
		).toBeInTheDocument();
		expect(screen.queryByRole("link", { name: "Open Branches" })).toBeNull();
	});

	it("shows a not-authorized message for users with no staff role", () => {
		hooks.useAdminAccount.mockReturnValue(
			queryStub({ roles: [], customerProfile: null }),
		);

		render(<AdminLanding />);

		expect(
			screen.getByRole("heading", { name: "Not authorized" }),
		).toBeInTheDocument();
		expect(screen.queryByRole("link")).toBeNull();
	});

	it("shows a no-admin-tools message for a staff role without admin access", () => {
		hooks.useAdminAccount.mockReturnValue(
			queryStub(
				accountWith({
					role: "SALES",
					branchId: "b1",
					branchName: "Chuka Main",
				}),
			),
		);

		render(<AdminLanding />);

		expect(
			screen.getByRole("heading", { name: "No admin tools" }),
		).toBeInTheDocument();
		expect(screen.queryByRole("link")).toBeNull();
	});
});
