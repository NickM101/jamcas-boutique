/**
 * Absolute public URL of the web app, for sitemap.xml, robots.txt and
 * metadataBase. NEXT_PUBLIC_SITE_URL wins; the Vercel deployment URL is the
 * next fallback, then local development.
 */
export function getSiteUrl(
	env: Readonly<Record<string, string | undefined>> = process.env,
): string {
	const configured = env.NEXT_PUBLIC_SITE_URL?.trim();
	if (configured) {
		try {
			return new URL(configured).origin;
		} catch {
			// Fall through to the deployment URL rather than emit a bad sitemap.
		}
	}

	const vercelUrl = env.VERCEL_URL?.trim().replace(/^https?:\/\//, "");
	if (vercelUrl) {
		return `https://${vercelUrl.replace(/\/+$/, "")}`;
	}

	return "http://localhost:3001";
}
