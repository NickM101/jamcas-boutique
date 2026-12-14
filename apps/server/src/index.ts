import { trpcServer } from "@hono/trpc-server";
import { appRouter } from "@jamcas-boutique/api/routers/index";
import { LocalMediaStorage } from "@jamcas-boutique/media";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { logger } from "hono/logger";

import { createContext } from "./context";
import { ENV } from "./env.server";
import { auth, media } from "./services";

const app = new Hono();

app.use(logger());
app.use(
	"/*",
	cors({
		origin: ENV.CORS_ORIGIN,
		allowMethods: ["GET", "POST", "OPTIONS"],
		allowHeaders: ["Content-Type", "Authorization"],
		credentials: true,
	}),
);

app.on(["POST", "GET"], "/api/auth/*", async (c) => auth.handler(c.req.raw));

// Serve files written by the local media driver in development.
// With the Cloudinary driver the browser loads images directly from Cloudinary.
app.get("/media/:name", async (c) => {
	if (!(media instanceof LocalMediaStorage)) return c.notFound();
	const path = media.resolve(c.req.param("name"));
	if (!path) return c.notFound();
	const file = Bun.file(path);
	if (!(await file.exists())) return c.notFound();
	return new Response(file, {
		headers: { "Cache-Control": "public, max-age=31536000, immutable" },
	});
});

app.use(
	"/trpc/*",
	trpcServer({
		endpoint: "/trpc",
		router: appRouter,
		createContext: (_opts, context) => {
			return createContext({ context });
		},
	}),
);

app.get("/", (c) => {
	return c.text("OK");
});

export default {
	port: Number(process.env.PORT ?? 3000),
	fetch: app.fetch,
};
