"use client";

import { Button } from "@jamcas-boutique/ui/components/button";
import { useEffect, useId, useRef } from "react";

const FOCUSABLE =
	'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

type DialogProps = {
	open: boolean;
	title: string;
	description?: string;
	onClose: () => void;
	children: React.ReactNode;
	footer?: React.ReactNode;
	closeDisabled?: boolean;
};

/**
 * Staff-only modal primitive. Focus moves into the panel, Tab is trapped and
 * Escape closes it. No backdrop click: the explicit close button keeps the
 * interaction keyboard-accessible.
 */
export function Dialog({
	open,
	title,
	description,
	onClose,
	children,
	footer,
	closeDisabled = false,
}: DialogProps) {
	const titleId = useId();
	const descriptionId = useId();
	const panelRef = useRef<HTMLDivElement>(null);
	const onCloseRef = useRef(onClose);
	const closeDisabledRef = useRef(closeDisabled);

	useEffect(() => {
		onCloseRef.current = onClose;
		closeDisabledRef.current = closeDisabled;
	});

	useEffect(() => {
		if (!open) {
			return;
		}

		const previouslyFocused =
			document.activeElement instanceof HTMLElement
				? document.activeElement
				: null;
		const panel = panelRef.current;
		const initialFocus =
			panel?.querySelector<HTMLElement>("[data-autofocus]") ??
			panel?.querySelector<HTMLElement>(FOCUSABLE);
		initialFocus?.focus();

		function handleKeyDown(event: KeyboardEvent) {
			if (event.key === "Escape") {
				event.preventDefault();
				if (!closeDisabledRef.current) {
					onCloseRef.current();
				}
				return;
			}

			if (event.key !== "Tab" || !panel) {
				return;
			}

			const focusable = [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)];
			const first = focusable[0];
			const last = focusable[focusable.length - 1];
			if (!first || !last) {
				return;
			}

			if (event.shiftKey && document.activeElement === first) {
				event.preventDefault();
				last.focus();
			} else if (!event.shiftKey && document.activeElement === last) {
				event.preventDefault();
				first.focus();
			}
		}

		document.addEventListener("keydown", handleKeyDown);
		const previousOverflow = document.body.style.overflow;
		document.body.style.overflow = "hidden";

		return () => {
			document.removeEventListener("keydown", handleKeyDown);
			document.body.style.overflow = previousOverflow;
			previouslyFocused?.focus();
		};
	}, [open]);

	if (!open) {
		return null;
	}

	return (
		<div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4">
			<div
				ref={panelRef}
				role="dialog"
				aria-modal="true"
				aria-labelledby={titleId}
				aria-describedby={description ? descriptionId : undefined}
				className="bg-card text-card-foreground max-h-[90svh] w-full overflow-y-auto border p-4 shadow-lg sm:max-w-lg"
			>
				<div className="mb-4 flex items-start justify-between gap-4">
					<div>
						<h2 id={titleId} className="text-lg font-semibold">
							{title}
						</h2>
						{description ? (
							<p
								id={descriptionId}
								className="text-muted-foreground mt-1 text-sm"
							>
								{description}
							</p>
						) : null}
					</div>
					<Button
						type="button"
						variant="ghost"
						size="icon"
						aria-label="Close dialog"
						onClick={onClose}
						disabled={closeDisabled}
					>
						<span aria-hidden="true">×</span>
					</Button>
				</div>
				{children}
				{footer ? (
					<div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
						{footer}
					</div>
				) : null}
			</div>
		</div>
	);
}
