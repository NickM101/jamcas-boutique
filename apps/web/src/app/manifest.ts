import type { MetadataRoute } from "next";

import { STORE_INFO } from "@/lib/store-info";

export default function manifest(): MetadataRoute.Manifest {
	return {
		name: "Jamcas Boutique",
		short_name: "Jamcas",
		description: `Ready-made outfits for every occasion at ${STORE_INFO.shortAddress}, Kenya.`,
		id: "/",
		lang: "en",
		start_url: "/",
		scope: "/",
		display: "standalone",
		orientation: "portrait",
		background_color: "#f7f1e6",
		theme_color: "#1f4d3a",
		icons: [
			{
				src: "/icons/icon-192.png",
				sizes: "192x192",
				type: "image/png",
				purpose: "any",
			},
			{
				src: "/icons/icon-512.png",
				sizes: "512x512",
				type: "image/png",
				purpose: "any",
			},
			{
				src: "/icons/icon-maskable-512.png",
				sizes: "512x512",
				type: "image/png",
				purpose: "maskable",
			},
		],
	};
}
