"use client";

import { Button } from "@jamcas-boutique/ui/components/button";
import { useEffect, useState } from "react";

/**
 * The service worker is only registered in production builds, or in
 * development/E2E when NEXT_PUBLIC_ENABLE_SW=1 is set. Registering it during
 * normal development would interfere with hot module replacement.
 */
export function isServiceWorkerEnabled(
	nodeEnv = process.env.NODE_ENV,
	enableSw = process.env.NEXT_PUBLIC_ENABLE_SW,
) {
	return nodeEnv === "production" || enableSw === "1";
}

export function RegisterServiceWorker() {
	const [updateReady, setUpdateReady] = useState(false);
	const [dismissed, setDismissed] = useState(false);

	useEffect(() => {
		if (!isServiceWorkerEnabled() || !("serviceWorker" in navigator)) {
			return;
		}

		let cancelled = false;
		let registration: ServiceWorkerRegistration | undefined;

		const onUpdateFound = () => {
			const installing = registration?.installing;
			if (!installing) {
				return;
			}
			installing.addEventListener("statechange", () => {
				if (
					installing.state === "installed" &&
					navigator.serviceWorker.controller
				) {
					setUpdateReady(true);
				}
			});
		};

		navigator.serviceWorker
			.register("/sw.js", { scope: "/", updateViaCache: "none" })
			.then((registered) => {
				if (cancelled) {
					return;
				}
				registration = registered;
				if (registered.waiting && navigator.serviceWorker.controller) {
					setUpdateReady(true);
				}
				registered.addEventListener("updatefound", onUpdateFound);
			})
			.catch(() => {
				// Offline support is progressive enhancement; the app still works.
			});

		return () => {
			cancelled = true;
			registration?.removeEventListener("updatefound", onUpdateFound);
		};
	}, []);

	if (!updateReady || dismissed) {
		return null;
	}

	return (
		<div
			role="status"
			aria-live="polite"
			className="bg-background fixed inset-x-3 bottom-3 z-50 mx-auto flex max-w-md flex-wrap items-center justify-between gap-2 border p-3 shadow-lg"
		>
			<p className="text-sm">A new version of Jamcas Boutique is ready.</p>
			<div className="flex gap-2">
				<Button variant="ghost" onClick={() => setDismissed(true)}>
					Later
				</Button>
				<Button onClick={() => window.location.reload()}>Reload</Button>
			</div>
		</div>
	);
}
