import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { InstallPrompt } from "./install-prompt";

const DISMISS_KEY = "jamcas:pwa-install-dismissed";

type InstallEvent = Event & {
	prompt: ReturnType<typeof vi.fn>;
	userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
};

function mockMatchMedia(matches: boolean) {
	Object.defineProperty(window, "matchMedia", {
		configurable: true,
		writable: true,
		value: vi.fn().mockImplementation((query: string) => ({
			matches,
			media: query,
			onchange: null,
			addListener: vi.fn(),
			removeListener: vi.fn(),
			addEventListener: vi.fn(),
			removeEventListener: vi.fn(),
			dispatchEvent: vi.fn(),
		})),
	});
}

function mockUserAgent(userAgent: string) {
	Object.defineProperty(window.navigator, "userAgent", {
		configurable: true,
		value: userAgent,
	});
}

function fireBeforeInstallPrompt(
	outcome: "accepted" | "dismissed" = "accepted",
): InstallEvent {
	const event = new Event("beforeinstallprompt") as InstallEvent;
	event.prompt = vi.fn().mockResolvedValue(undefined);
	event.userChoice = Promise.resolve({ outcome, platform: "web" });
	act(() => {
		window.dispatchEvent(event);
	});
	return event;
}

describe("InstallPrompt", () => {
	beforeEach(() => {
		localStorage.clear();
		mockMatchMedia(false);
		mockUserAgent("Mozilla/5.0 (Linux; Android 14) Chrome/130.0 Mobile");
	});

	afterEach(() => {
		vi.restoreAllMocks();
	});

	it("captures beforeinstallprompt and shows the install prompt", async () => {
		render(<InstallPrompt />);
		fireBeforeInstallPrompt();

		expect(
			await screen.findByRole("region", { name: "Install Jamcas Boutique" }),
		).toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Install" })).toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Later" })).toBeInTheDocument();
	});

	it("calls prompt() when Install is clicked", async () => {
		const user = userEvent.setup();
		render(<InstallPrompt />);
		const event = fireBeforeInstallPrompt();

		await user.click(await screen.findByRole("button", { name: "Install" }));

		expect(event.prompt).toHaveBeenCalledTimes(1);
		expect(
			screen.queryByRole("region", { name: "Install Jamcas Boutique" }),
		).not.toBeInTheDocument();
	});

	it("remembers dismissal in localStorage", async () => {
		const user = userEvent.setup();
		const { unmount } = render(<InstallPrompt />);
		fireBeforeInstallPrompt();

		await user.click(await screen.findByRole("button", { name: "Later" }));

		expect(localStorage.getItem(DISMISS_KEY)).toBe("1");
		expect(
			screen.queryByRole("region", { name: "Install Jamcas Boutique" }),
		).not.toBeInTheDocument();

		unmount();
		render(<InstallPrompt />);
		fireBeforeInstallPrompt();

		expect(
			screen.queryByRole("region", { name: "Install Jamcas Boutique" }),
		).not.toBeInTheDocument();
	});

	it("shows Add to Home Screen instructions on iOS", async () => {
		mockUserAgent(
			"Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
		);
		render(<InstallPrompt />);

		expect(
			await screen.findByRole("region", { name: "Install Jamcas Boutique" }),
		).toBeInTheDocument();
		expect(screen.getByText("Add to Home Screen")).toBeInTheDocument();
		expect(
			screen.queryByRole("button", { name: "Install" }),
		).not.toBeInTheDocument();
	});

	it("stays hidden when the app is already installed", async () => {
		mockMatchMedia(true);
		render(<InstallPrompt />);
		fireBeforeInstallPrompt();

		expect(
			screen.queryByRole("region", { name: "Install Jamcas Boutique" }),
		).not.toBeInTheDocument();
	});
});
