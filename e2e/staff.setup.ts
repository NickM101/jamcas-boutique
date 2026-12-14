import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";

import { expect, type Page, test as setup } from "@playwright/test";

import {
	ensureCustomerProfile,
	LOYALTY_CUSTOMER_IDENTITY_FILE,
	type LoyaltyCustomerIdentity,
	uniqueCustomerPhone,
} from "./loyalty-db";
import { assignRoleByEmail } from "./staff-db";

/**
 * Staff E2E setup project.
 *
 * Creates real Better Auth users through the API and saves storageState for
 * the staff project. Emails are unique per run so repeated runs never collide.
 * The staff user gets an OWNER assignment (still recorded against the seeded
 * main branch) because the transfer spec must dispatch from one branch and
 * receive at the other. OWNER is the only role that reaches every branch under
 * P-007; the customer user gets no assignment at all, but its customer profile
 * gets a per-run phone so the loyalty specs can attach it at the POS.
 */

const API_URL = process.env.E2E_API_URL ?? "http://localhost:3000";
const WEB_ORIGIN = process.env.E2E_WEB_ORIGIN ?? "http://localhost:3001";
const AUTH_DIR = "e2e/.auth";

// Kept private: importing this module from a spec would register the setup
// tests again. Specs reference the paths directly.
const STAFF_STATE = `${AUTH_DIR}/staff.json`;
const CUSTOMER_STATE = `${AUTH_DIR}/customer.json`;

const PASSWORD = "E2E-passw0rd-123";
const STAFF_BRANCH = "Jamcas Boutique - Main Branch";

function uniqueEmail(label: string) {
	return `e2e-${label}-${Date.now()}-${randomUUID().slice(0, 8)}@example.test`;
}

/** Sign up through Better Auth on the API; cookies land in the page context. */
async function signUp(page: Page, label: string) {
	const email = uniqueEmail(label);
	const response = await page.request.post(
		`${API_URL}/api/auth/sign-up/email`,
		{
			data: { email, password: PASSWORD, name: `E2E ${label}` },
			headers: { Origin: WEB_ORIGIN },
		},
	);

	expect(
		response.ok(),
		`sign-up for ${label} failed: ${response.status()} ${await response.text()}`,
	).toBeTruthy();

	return email;
}

setup("create a staff session", async ({ page }) => {
	await mkdir(AUTH_DIR, { recursive: true });

	const email = await signUp(page, "staff");
	await assignRoleByEmail({
		email,
		role: "OWNER",
		branchName: STAFF_BRANCH,
	});

	await page.context().storageState({ path: STAFF_STATE });
});

setup("create a signed-in customer session", async ({ page }) => {
	await mkdir(AUTH_DIR, { recursive: true });

	const email = await signUp(page, "customer");
	const identity: LoyaltyCustomerIdentity = {
		email,
		fullName: "E2E Loyalty Customer",
		phone: uniqueCustomerPhone(),
	};
	// The loyalty specs attach this profile at the POS by phone and then read
	// its account page, so persist the identity next to the storage state.
	await ensureCustomerProfile(identity);
	await writeFile(
		LOYALTY_CUSTOMER_IDENTITY_FILE,
		JSON.stringify(identity, null, 2),
	);

	await page.context().storageState({ path: CUSTOMER_STATE });
});
