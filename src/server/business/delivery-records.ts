import Decimal from "decimal.js";
import { z } from "zod";
import type { DemoState } from "@/demo/schema";
import { normalizeCaseState } from "@/demo/case-adapter";
import {
  supplyRecordsSchema,
  toSupplyRecords,
  fromSupplyRecords,
} from "./supply-records";

export const deliveryRecordsSchema = supplyRecordsSchema.extend({
  remainder: supplyRecordsSchema.shape.remainder.refine(
    (r) => !["route", "routeOrderIds", "km"].some((key) => key in r),
  ),
  delivery_plan: z
    .object({
      id: z.literal("default"),
      manual_km: z
        .string()
        .max(100)
        .refine((value) => {
          try {
            const n = new Decimal(value);
            return (
              n.isFinite() &&
              n.gte(0) &&
              n.lte(1000000) &&
              n.decimalPlaces() <= 4
            );
          } catch {
            return false;
          }
        }),
    })
    .strict(),
  delivery_stops: z
    .array(
      z
        .object({
          plan_id: z.literal("default"),
          order_id: z.string().regex(/^[A-Za-z0-9_-]{1,120}$/),
          position: z.number().int().nonnegative(),
        })
        .strict(),
    )
    .max(500),
});
export type DeliveryRecords = z.infer<typeof deliveryRecordsSchema>;

export function toDeliveryRecords(source: DemoState): DeliveryRecords {
  const state = normalizeCaseState(source),
    supply = toSupplyRecords(state);
  return deliveryRecordsSchema.parse({
    ...supply,
    remainder: Object.fromEntries(
      Object.entries(supply.remainder).filter(
        ([key]) => !["route", "routeOrderIds", "km"].includes(key),
      ),
    ),
    delivery_plan: {
      id: "default",
      manual_km: new Decimal(state.km).toFixed(),
    },
    delivery_stops: state.routeOrderIds!.map((order_id, position) => ({
      plan_id: "default",
      order_id,
      position,
    })),
  });
}

export function fromDeliveryRecords(input: unknown): DemoState {
  const r = deliveryRecordsSchema.parse(input);
  const { delivery_plan, delivery_stops, ...supply } = r;
  const stops = [...delivery_stops].sort((a, b) => a.position - b.position);
  if (
    stops.some((stop, index) => stop.position !== index) ||
    new Set(stops.map((s) => s.order_id)).size !== stops.length
  )
    throw new Error("Invalid delivery stop sequence");
  const orders = [...r.orders].sort((a, b) => a.position - b.position);
  return fromSupplyRecords({
    ...supply,
    remainder: {
      ...r.remainder,
      km: Number(delivery_plan.manual_km),
      routeOrderIds: stops.map((s) => s.order_id),
      route: stops.map((s) => orders.findIndex((o) => o.id === s.order_id)),
    },
  });
}
