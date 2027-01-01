import type { MetadataRoute } from "next";

import { getSiteUrl } from "@/lib/site-url";

/**
 * Public, indexable routes only. Account, staff, cart and checkout URLs are
 * deliberately excluded (and disallowed in robots.ts); product pages are
 * linked from /shop and /occasions.
 */
const ROUTES: {
	path: string;
	changeFrequency: MetadataRoute.Sitemap[number]["changeFrequency"];
	priority: number;
}[] = [
	{ path: "/", changeFrequency: "weekly", priority: 1 },
	{ path: "/shop", changeFrequency: "daily", priority: 0.9 },
	{ path: "/occasions", changeFrequency: "weekly", priority: 0.8 },
	{ path: "/returns", changeFrequency: "monthly", priority: 0.4 },
	{ path: "/payments", changeFrequency: "monthly", priority: 0.4 },
	{ path: "/terms", changeFrequency: "monthly", priority: 0.3 },
	{ path: "/privacy", changeFrequency: "monthly", priority: 0.3 },
	{ path: "/sitemap", changeFrequency: "monthly", priority: 0.2 },
];

export default function sitemap(): MetadataRoute.Sitemap {
	const baseUrl = getSiteUrl();
	const lastModified = new Date();

	return ROUTES.map(({ path, changeFrequency, priority }) => ({
		url: path === "/" ? baseUrl : `${baseUrl}${path}`,
		lastModified,
		changeFrequency,
		priority,
	}));
}
