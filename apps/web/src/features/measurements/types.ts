import type { AppRouter } from "@jamcas-boutique/api/routers/index";
import type { inferRouterOutputs } from "@trpc/server";

/** Measurement views are derived from the API so the web app never invents fields. */
type RouterOutputs = inferRouterOutputs<AppRouter>;

export type MeasurementSnapshot = RouterOutputs["measurements"]["me"][number];
export type MeasurementUnit = MeasurementSnapshot["unit"];
