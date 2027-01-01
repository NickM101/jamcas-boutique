import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";

import "../index.css";
import Header from "@/components/header";
import Providers from "@/components/providers";
import { SiteFooter } from "@/components/store/site-footer";
import { InstallPrompt } from "@/features/pwa/install-prompt";
import { RegisterServiceWorker } from "@/features/pwa/register-service-worker";
import { getSiteUrl } from "@/lib/site-url";
import { STORE_INFO } from "@/lib/store-info";

const geistSans = Geist({
	variable: "--font-geist-sans",
	subsets: ["latin"],
});

const geistMono = Geist_Mono({
	variable: "--font-geist-mono",
	subsets: ["latin"],
});

export const metadata: Metadata = {
	metadataBase: new URL(getSiteUrl()),
	title: "Jamcas Boutique",
	description: `Ready-made outfits for every occasion at ${STORE_INFO.shortAddress}, Kenya.`,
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
					<div className="grid min-h-svh grid-cols-[minmax(0,1fr)] grid-rows-[auto_1fr_auto]">
						<Header />
						{children}
						<SiteFooter />
					</div>
					<InstallPrompt />
					<RegisterServiceWorker />
				</Providers>
			</body>
		</html>
	);
}
