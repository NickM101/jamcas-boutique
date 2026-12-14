"use client";

import { Button } from "@jamcas-boutique/ui/components/button";
import { useEffect, useState } from "react";

const DISMISS_KEY = "jamcas:pwa-install-dismissed";

type BeforeInstallPromptEvent = Event & {
	prompt: () => Promise<void>;
	userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
};

type PromptState =
	| { kind: "hidden" }
	| { kind: "install"; event: BeforeInstallPromptEvent }
	| { kind: "ios" };

function isStandalone() {
	if (window.matchMedia("(display-mode: standalone)").matches) {
		return true;
	}
	return (
		(navigator as Navigator & { standalone?: boolean }).standalone === true
	);
}

function isIos() {
	return (
		/iPad|iPhone|iPod/.test(navigator.userAgent) && !("MSStream" in window)
	);
}

function isDismissed() {
	try {
		return window.localStorage.getItem(DISMISS_KEY) === "1";
	} catch {
		return false;
	}
}

function rememberDismissal() {
	try {
		window.localStorage.setItem(DISMISS_KEY, "1");
	} catch {
		// Storage can be unavailable (private mode); the prompt just reappears.
	}
}

export function InstallPrompt() {
	const [state, setState] = useState<PromptState>({ kind: "hidden" });

	useEffect(() => {
		if (isDismissed() || isStandalone()) {
			return;
		}

		if (isIos()) {
			setState({ kind: "ios" });
			return;
		}

		const onBeforeInstallPrompt = (event: Event) => {
			event.preventDefault();
			setState({ kind: "install", event: event as BeforeInstallPromptEvent });
		};
		const onAppInstalled = () => setState({ kind: "hidden" });

		window.addEventListener("beforeinstallprompt", onBeforeInstallPrompt);
		window.addEventListener("appinstalled", onAppInstalled);
		return () => {
			window.removeEventListener("beforeinstallprompt", onBeforeInstallPrompt);
			window.removeEventListener("appinstalled", onAppInstalled);
		};
	}, []);

	function dismiss() {
		rememberDismissal();
		setState({ kind: "hidden" });
	}

	async function install(event: BeforeInstallPromptEvent) {
		setState({ kind: "hidden" });
		await event.prompt();
		await event.userChoice;
	}

	if (state.kind === "hidden") {
		return null;
	}

	return (
		<section
			aria-label="Install Jamcas Boutique"
			className="bg-background fixed inset-x-3 bottom-3 z-50 mx-auto max-w-md border p-4 shadow-lg"
		>
			<p className="text-sm font-semibold">Install Jamcas Boutique</p>
			{state.kind === "install" ? (
				<>
					<p className="text-muted-foreground mt-1 text-sm">
						Add the boutique to your home screen for quicker browsing and
						offline help.
					</p>
					<div className="mt-3 flex justify-end gap-2">
						<Button variant="ghost" onClick={dismiss}>
							Later
						</Button>
						<Button onClick={() => install(state.event)}>Install</Button>
					</div>
				</>
			) : (
				<>
					<p className="text-muted-foreground mt-1 text-sm">
						Tap the Share button in Safari, then choose{" "}
						<span className="text-foreground font-medium">
							Add to Home Screen
						</span>
						.
					</p>
					<div className="mt-3 flex justify-end">
						<Button variant="ghost" onClick={dismiss}>
							Got it
						</Button>
					</div>
				</>
			)}
		</section>
	);
}
