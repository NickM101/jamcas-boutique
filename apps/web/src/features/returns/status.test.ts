import { describe, expect, it } from "vitest";

import { availableStaffActions, hasBranchRole } from "./status";

const MAIN = "branch-main";
const ANNEX = "branch-annex";

describe("returns staff action visibility", () => {
	it("lets an OWNER act at any branch even when assigned to one", () => {
		const roles = [{ role: "OWNER" as const, branchId: MAIN }];

		expect(hasBranchRole(roles, ["OWNER", "MANAGER"], ANNEX)).toBe(true);
		expect(
			availableStaffActions({
				status: "REQUESTED",
				branchId: ANNEX,
				roles,
			}),
		).toEqual(expect.arrayContaining(["approve", "reject"]));
	});

	it("scopes a MANAGER to their assigned branch", () => {
		const roles = [{ role: "MANAGER" as const, branchId: MAIN }];

		expect(hasBranchRole(roles, ["OWNER", "MANAGER"], ANNEX)).toBe(false);
		expect(
			availableStaffActions({
				status: "REQUESTED",
				branchId: ANNEX,
				roles,
			}),
		).toEqual([]);
	});

	it("lets SALES process but not approve at their branch", () => {
		const roles = [{ role: "SALES" as const, branchId: MAIN }];

		expect(
			availableStaffActions({
				status: "REQUESTED",
				branchId: MAIN,
				roles,
			}),
		).not.toContain("approve");
		expect(
			availableStaffActions({
				status: "APPROVED",
				branchId: MAIN,
				roles,
			}),
		).toContain("receive");
	});

	it("treats a null branch assignment as all branches", () => {
		expect(
			hasBranchRole([{ role: "OWNER", branchId: null }], ["OWNER"], ANNEX),
		).toBe(true);
	});
});
