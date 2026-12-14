import { trpcServer } from "@hono/trpc-server";
import { requireRole } from "@jamcas-boutique/api/authz";
import { appRouter } from "@jamcas-boutique/api/routers/index";
import { addProductImage } from "@jamcas-boutique/api/services/admin/catalogue";
import {
	MAX_IMAGE_BYTES,
	validateImageUpload,
} from "@jamcas-boutique/api/services/admin/images";
import { ServiceError } from "@jamcas-boutique/api/services/errors";
import { handlePaystackWebhook } from "@jamcas-boutique/api/services/payments";
import { LocalMediaStorage } from "@jamcas-boutique/media";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { logger } from "hono/logger";

import { createContext } from "./context";
import { ENV } from "./env.server";
import { auth, db, media } from "./services";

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

// Paystack webhook (S-009). The raw body is required for HMAC verification, so
// it is read as text before any parsing. Disabled when no secret is configured.
app.post("/payments/paystack/webhook", async (c) => {
	const secretKey = ENV.PAYSTACK_SECRET_KEY;
	if (!secretKey) {
		return c.json({ error: "Paystack is not configured" }, 503);
	}

	const rawBody = await c.req.text();
	const signature = c.req.header("x-paystack-signature") ?? "";
	const { db } = await createContext({ context: c });

	try {
		const result = await handlePaystackWebhook(db, {
			rawBody,
			signature,
			secretKey,
		});
		return c.json({ received: true, duplicate: result.duplicate });
	} catch (error) {
		if (error instanceof ServiceError) {
			return c.json(
				{ error: error.message },
				error.code === "FORBIDDEN" ? 401 : 400,
			);
		}
		throw error;
	}
});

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

const UUID_PATTERN =
	/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Staff product image upload (A-010). Authorization and validation happen
 * server-side: the session is resolved from the request headers, the caller
 * must be OWNER/MANAGER, and the bytes (not the filename or client MIME) must
 * be a JPEG, PNG or WebP of at most 5 MB. The product_images row is written by
 * the API service so sort order and the single-primary invariant hold.
 */
app.post("/media/upload", async (c) => {
	const session = await auth.api.getSession({ headers: c.req.raw.headers });

	let caller: Awaited<ReturnType<typeof requireRole>>;
	try {
		caller = await requireRole(db, session, ["OWNER", "MANAGER"]);
	} catch (error) {
		const code = (error as { code?: string }).code;
		if (code === "UNAUTHORIZED") {
			return c.json({ error: "Authentication required" }, 401);
		}
		if (code === "FORBIDDEN") {
			return c.json(
				{ error: "You do not have permission for this action" },
				403,
			);
		}
		throw error;
	}

	const body = await c.req.parseBody().catch(() => null);
	if (!body) {
		return c.json({ error: "Invalid multipart form data" }, 400);
	}
	const file = body.file;
	const productId = body.productId;
	const alt = body.alt;

	if (!(file instanceof File)) {
		return c.json({ error: "file is required" }, 400);
	}
	if (typeof productId !== "string" || !UUID_PATTERN.test(productId)) {
		return c.json({ error: "productId is required" }, 400);
	}
	if (file.size > MAX_IMAGE_BYTES) {
		return c.json({ error: "Images must be at most 5 MB" }, 413);
	}

	const bytes = new Uint8Array(await file.arrayBuffer());
	let contentType: ReturnType<typeof validateImageUpload>;
	try {
		contentType = validateImageUpload({
			bytes,
			declaredType: file.type,
			size: file.size,
		});
	} catch (error) {
		if (error instanceof ServiceError) {
			return c.json({ error: error.message }, 400);
		}
		throw error;
	}

	const stored = await media.upload({
		data: bytes,
		filename: file.name || "image",
		contentType,
	});

	try {
		const image = await addProductImage(db, {
			productId,
			publicId: stored.publicId,
			secureUrl: stored.url,
			alt:
				typeof alt === "string" && alt.trim() ? alt.trim().slice(0, 200) : null,
			actorUserId: caller.userId,
		});
		return c.json(image, 201);
	} catch (error) {
		// Do not leave an orphaned file when the database write fails.
		await media.delete(stored.publicId).catch(() => {});
		if (error instanceof ServiceError) {
			const status =
				error.code === "NOT_FOUND"
					? 404
					: error.code === "CONFLICT"
						? 409
						: 400;
			return c.json({ error: error.message }, status);
		}
		throw error;
	}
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
