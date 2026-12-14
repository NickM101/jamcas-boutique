import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
	isServiceWorkerEnabled,
	RegisterServiceWorker,
} from "./register-service-worker";

const register = vi.fn();
let controller: ServiceWorker | null = null;

function mockServiceWorker() {
	controller = null;
	Object.defineProperty(window.navigator, "serviceWorker", {
		configurable: true,
		value: {
			register,
			get controller() {
				return controller;
			},
		},
	});
}

describe("isServiceWorkerEnabled", () => {
	it("is disabled in development without the opt-in flag", () => {
		expect(isServiceWorkerEnabled("development", undefined)).toBe(false);
		expect(isServiceWorkerEnabled("development", "")).toBe(false);
	});

	it("is enabled in production", () => {
		expect(isServiceWorkerEnabled("production", undefined)).toBe(true);
	});

	it("is enabled in development with the opt-in flag", () => {
		expect(isServiceWorkerEnabled("development", "1")).toBe(true);
	});
});

describe("RegisterServiceWorker", () => {
	beforeEach(() => {
		register.mockReset().mockResolvedValue({
			waiting: null,
			installing: null,
			addEventListener: vi.fn(),
			removeEventListener: vi.fn(),
		});
		mockServiceWorker();
	});

	afterEach(() => {
		vi.unstubAllEnvs();
	});

	it("does not register in development without the flag", async () => {
		vi.stubEnv("NODE_ENV", "development");
		vi.stubEnv("NEXT_PUBLIC_ENABLE_SW", "");
		render(<RegisterServiceWorker />);

		await Promise.resolve();

		expect(register).not.toHaveBeenCalled();
	});

	it("registers when NEXT_PUBLIC_ENABLE_SW=1", async () => {
		vi.stubEnv("NODE_ENV", "development");
		vi.stubEnv("NEXT_PUBLIC_ENABLE_SW", "1");
		render(<RegisterServiceWorker />);

		await waitFor(() => {
			expect(register).toHaveBeenCalledWith("/sw.js", {
				scope: "/",
				updateViaCache: "none",
			});
		});
	});

	it("registers in production", async () => {
		vi.stubEnv("NODE_ENV", "production");
		vi.stubEnv("NEXT_PUBLIC_ENABLE_SW", "");
		render(<RegisterServiceWorker />);

		await waitFor(() => {
			expect(register).toHaveBeenCalledTimes(1);
		});
	});

	it("shows a dismissible update notice without reloading the page", async () => {
		vi.stubEnv("NODE_ENV", "production");
		controller = {} as ServiceWorker;
		register.mockResolvedValue({
			waiting: { state: "installed" } as ServiceWorker,
			installing: null,
			addEventListener: vi.fn(),
			removeEventListener: vi.fn(),
		});
		const user = userEvent.setup();
		render(<RegisterServiceWorker />);

		expect(
			await screen.findByText("A new version of Jamcas Boutique is ready."),
		).toBeInTheDocument();

		await user.click(screen.getByRole("button", { name: "Later" }));

		expect(
			screen.queryByText("A new version of Jamcas Boutique is ready."),
		).not.toBeInTheDocument();
	});
});
