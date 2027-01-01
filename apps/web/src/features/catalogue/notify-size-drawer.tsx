"use client";

import { Button } from "@jamcas-boutique/ui/components/button";
import { Input } from "@jamcas-boutique/ui/components/input";
import { Label } from "@jamcas-boutique/ui/components/label";
import { useMutation } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { useState } from "react";

import { Drawer } from "@/components/store/drawer";
import { useTRPC } from "@/utils/trpc";

type NotifyFormProps = {
	productId: string;
	productName: string;
	size: string;
	onClose: () => void;
};

function NotifyForm({
	productId,
	productName,
	size,
	onClose,
}: NotifyFormProps) {
	const trpc = useTRPC();
	const [phone, setPhone] = useState("");
	const request = useMutation(
		trpc.stockNotifications.request.mutationOptions(),
	);

	if (request.isSuccess) {
		return (
			<div role="status" className="space-y-4">
				<span className="bg-primary/10 text-primary flex size-12 items-center justify-center rounded-full">
					<Check aria-hidden="true" className="animate-check-pop size-6" />
				</span>
				<div className="space-y-1">
					<p className="font-medium">You’re on the list</p>
					<p className="text-muted-foreground text-sm">
						If {productName} in size {size} becomes available again, we will
						notify you by WhatsApp.
					</p>
				</div>
				<Button
					type="button"
					variant="outline"
					className="min-h-11"
					onClick={onClose}
				>
					Keep shopping
				</Button>
			</div>
		);
	}

	return (
		<form
			className="space-y-5"
			onSubmit={(event) => {
				event.preventDefault();
				request.mutate({ productId, size, phone });
			}}
		>
			<p className="text-muted-foreground text-sm">
				If this size becomes available again, we will notify you by WhatsApp.
			</p>

			<div className="space-y-2">
				<Label htmlFor="notify-phone">WhatsApp number</Label>
				<Input
					id="notify-phone"
					type="tel"
					inputMode="tel"
					autoComplete="tel"
					placeholder="+254 7xx xxx xxx"
					required
					minLength={7}
					maxLength={30}
					value={phone}
					onChange={(event) => setPhone(event.target.value)}
					className="h-11"
					data-autofocus
				/>
			</div>

			{request.error ? (
				<p role="alert" className="text-destructive text-sm">
					{request.error.message}
				</p>
			) : null}

			<Button
				type="submit"
				size="lg"
				className="min-h-11 w-full"
				disabled={request.isPending}
			>
				{request.isPending ? "Sending…" : "Notify me"}
			</Button>

			<p className="text-muted-foreground text-xs">
				We only use your number to tell you about this size.
			</p>
		</form>
	);
}

type NotifySizeDrawerProps = {
	open: boolean;
	onClose: () => void;
	productId: string;
	productName: string;
	size: string | null;
};

/** Collects a WhatsApp number for one out-of-stock product size. */
export function NotifySizeDrawer({
	open,
	onClose,
	productId,
	productName,
	size,
}: NotifySizeDrawerProps) {
	return (
		<Drawer
			open={open && size !== null}
			onClose={onClose}
			title="Notify me"
			description={size ? `${productName} · Size ${size}` : undefined}
		>
			{size ? (
				<NotifyForm
					key={`${productId}-${size}`}
					productId={productId}
					productName={productName}
					size={size}
					onClose={onClose}
				/>
			) : null}
		</Drawer>
	);
}
