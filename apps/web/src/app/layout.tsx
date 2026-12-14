import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";

import "../index.css";
import Header from "@/components/header";
import Providers from "@/components/providers";
import { InstallPrompt } from "@/features/pwa/install-prompt";
import { RegisterServiceWorker } from "@/features/pwa/register-service-worker";

const geistSans = Geist({
	variable: "--font-geist-sans",
	subsets: ["latin"],
});

const geistMono = Geist_Mono({
	variable: "--font-geist-mono",
	subsets: ["latin"],
});

export const metadata: Metadata = {
	title: "Jamcas Boutique",
	description:
		"Ready-made outfits for every occasion, with two branches in Chuka, Kenya.",
	applicationName: "Jamcas Boutique",
	icons: {
		icon: [
			{ url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
			{ url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
		],
		apple: [
			{
				url: "/icons/apple-touch-icon.png",
				sizes: "180x180",
				type: "image/png",
			},
		],
	},
	appleWebApp: {
		capable: true,
		title: "Jamcas Boutique",
		statusBarStyle: "default",
	},
};

export const viewport: Viewport = {
	themeColor: "#1f4d3a",
};

export default function RootLayout({
	children,
}: Readonly<{
	children: React.ReactNode;
}>) {
	return (
		<html lang="en" suppressHydrationWarning>
			<body
				className={`${geistSans.variable} ${geistMono.variable} antialiased`}
			>
				<Providers>
					<div className="grid min-h-svh grid-rows-[auto_1fr]">
						<Header />
						{children}
					</div>
					<InstallPrompt />
					<RegisterServiceWorker />
				</Providers>
			</body>
		</html>
	);
}
