import { varlockNextConfigPlugin } from "@varlock/nextjs-integration/plugin";

const withVarlock = varlockNextConfigPlugin();

import type { NextConfig } from "next";

const nextConfig: NextConfig = {
	typedRoutes: true,
	reactCompiler: true,
	async redirects() {
		// The dashboard was retired in favour of the account pages; keep old
		// bookmarks and shared links landing somewhere useful.
		return [
			{
				source: "/dashboard",
				destination: "/account",
				permanent: false,
			},
		];
	},
};

export default withVarlock(nextConfig);
