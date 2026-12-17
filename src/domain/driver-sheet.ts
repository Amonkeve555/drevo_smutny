import type { DemoState } from "@/demo/schema";
import { lineProduct, normalizeCaseState } from "@/demo/case-adapter";
import {
  formatRunDate,
  normalizeRuns,
  runLabel,
  runLoad,
  runStops,
  type DeliveryRun,
} from "./delivery-runs";
import { deliveryOrigin } from "./mapy";

const kindLabels = {
  delivery: "Ruční závoz",
  pickup: "Vyzvednutí",
  other: "Jiná zastávka",
} as const;

export type SheetStop = {
  id: string;
  kind: string;
  title: string;
  place: string;
  contact: string;
  phone: string;
  note: string;
  reference: string;
  goods: { name: string; qty: number; unit: string }[];
  kg: number | null;
  done: boolean;
  navigateUrl: string;
};

/** Mapy.com search link for one address; opens the app on a phone. */
export const mapySearchUrl = (place: string) =>
  `https://mapy.com/fnc/v1/search?${new URLSearchParams({ query: place })}`;

/** Czech phone text to a tel: link target, or null when it has no digits. */
export function telHref(phone: string) {
  const compact = phone.replace(/[^\d+]/g, "");
  return /\d{3,}/.test(compact) ? `tel:${compact}` : null;
}

/** Everything a driver needs for one dated route, in driving order. */
export function driverSheet(source: DemoState, runId: string) {
  const state = normalizeRuns(normalizeCaseState(source));
  const runs: DeliveryRun[] = state.deliveryRuns ?? [];
  const run = runs.find((run) => run.id === runId);
  if (!run) return null;
  const load = runLoad(state, run);
  const stops = runStops(state, run).map((stop): SheetStop => {
    const kg = run.loads?.[stop.id] ?? null;
    if (stop.kind === "manual")
      return {
        id: stop.id,
        kind: kindLabels[stop.stop.kind],
        title: stop.stop.title,
        place: stop.stop.place,
        contact: stop.stop.contact,
        phone: stop.stop.phone,
        note: stop.stop.note,
        reference: "",
        goods: [],
        kg,
        done: stop.stop.done,
        navigateUrl: mapySearchUrl(stop.stop.place),
      };
    const order = stop.order;
    const quote = state.quotes.find((quote) => quote.id === order.quoteId);
    const goods = (quote?.lines ?? []).flatMap((line) => {
      try {
        const product = lineProduct(line, state);
        return [{ name: product.name, qty: line.qty, unit: product.unit }];
      } catch {
        return [];
      }
    });
    return {
      id: stop.id,
      kind: "Zakázka",
      title: order.customer,
      place: order.place,
      contact: "",
      phone: "",
      note: order.name,
      reference: [order.number, order.quoteId].filter(Boolean).join(" · "),
      goods,
      kg,
      done: order.status === "Dokončeno",
      navigateUrl: mapySearchUrl(order.place),
    };
  });
  return {
    run,
    title: runLabel(run, runs),
    date: formatRunDate(run.date),
    origin: deliveryOrigin,
    vehicle: load.vehicle,
    driver: run.driver?.trim() ?? "",
    driverPhone: run.driverPhone?.trim() ?? "",
    km: run.km,
    kg: load.kg,
    missingLoads: load.missing,
    stops,
  };
}
export type DriverSheet = NonNullable<ReturnType<typeof driverSheet>>;
