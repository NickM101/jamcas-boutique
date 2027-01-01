"use client";

import { Toaster } from "@jamcas-boutique/ui/components/sonner";
import { QueryClientProvider } from "@tanstack/react-query";
import { ReactQueryDevtools } from "@tanstack/react-query-devtools";
import { useState } from "react";

import { CartProvider } from "@/features/checkout/cart-context";
import { WishlistProvider } from "@/features/wishlist/wishlist-context";
import { getQueryClient, makeTRPCClient, TRPCProvider } from "@/utils/trpc";

import { ThemeProvider } from "./theme-provider";

/**
 * next-themes injects an inline script to apply the saved theme before paint.
 * The server copy runs normally, but a copy created on the client can never
 * execute, so mark it as an inert data block to avoid React 19's
 * "Encountered a script tag while rendering React component" warning.
 */
const themeScriptProps =
	typeof window === "undefined" ? undefined : { type: "application/json" };

export default function Providers({ children }: { children: React.ReactNode }) {
	const queryClient = getQueryClient();
	const [trpcClient] = useState(makeTRPCClient);

	return (
		<ThemeProvider
			attribute="class"
			defaultTheme="system"
			enableSystem
			disableTransitionOnChange
			scriptProps={themeScriptProps}
		>
			<QueryClientProvider client={queryClient}>
				<TRPCProvider trpcClient={trpcClient} queryClient={queryClient}>
					<CartProvider>
						<WishlistProvider>{children}</WishlistProvider>
					</CartProvider>
				</TRPCProvider>
				<ReactQueryDevtools />
			</QueryClientProvider>
			<Toaster richColors />
		</ThemeProvider>
	);
}
