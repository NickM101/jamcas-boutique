"use client";

import { Button } from "@jamcas-boutique/ui/components/button";
import { X } from "lucide-react";
import { type ReactNode, useEffect, useId, useRef } from "react";

const FOCUSABLE =
	'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

type DrawerProps = {
	open: boolean;
	title: string;
	description?: string;
	onClose: () => void;
	children: ReactNode;
	footer?: ReactNode;
};

/**
 * Storefront slide-over panel. Renders on the right on every breakpoint
 * (full width on small screens), traps focus, closes on Escape or backdrop
 * click and restores focus to the trigger.
 */
export function Drawer({
	open,
	title,
	description,
	onClose,
	children,
	footer,
}: DrawerProps) {
	const titleId = useId();
	const descriptionId = useId();
	const panelRef = useRef<HTMLDivElement>(null);
	const onCloseRef = useRef(onClose);

	useEffect(() => {
		onCloseRef.current = onClose;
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
				onCloseRef.current();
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
		<div className="fixed inset-0 z-50">
			<button
				type="button"
				aria-label="Close panel"
				tabIndex={-1}
				onClick={onClose}
				className="animate-in fade-in absolute inset-0 cursor-default bg-black/50"
			/>
			<div
				ref={panelRef}
				role="dialog"
				aria-modal="true"
				aria-labelledby={titleId}
				aria-describedby={description ? descriptionId : undefined}
				className="bg-background animate-in slide-in-from-right relative z-10 flex h-full w-full flex-col border-l shadow-xl duration-300 sm:max-w-md"
				style={{ marginLeft: "auto" }}
			>
				<div className="flex items-start justify-between gap-4 border-b p-4 sm:p-6">
					<div className="min-w-0">
						<h2 id={titleId} className="text-lg font-semibold tracking-tight">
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
						aria-label="Close"
						onClick={onClose}
						className="shrink-0"
					>
						<X aria-hidden="true" />
					</Button>
				</div>
				<div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
					{children}
				</div>
				{footer ? <div className="border-t p-4 sm:p-6">{footer}</div> : null}
			</div>
		</div>
	);
}
