import { z } from "zod";

/** Fixed departure point of every delivery route (the yard in Sivice). */
export const deliveryOrigin = "Sivice";
/** Mapy.com accepts at most 15 waypoints between start and end. */
export const maxRouteStops = 15;

export const mapyRouteRequestSchema = z
  .object({
    places: z
      .array(z.string().trim().min(1).max(200))
      .min(1)
      .max(maxRouteStops),
    roundTrip: z.boolean(),
  })
  .strict();
export type MapyRouteRequest = z.infer<typeof mapyRouteRequestSchema>;

export type MapyPoint = {
  query: string;
  label: string;
  lon: number;
  lat: number;
};
export type MapyRouteResult = {
  km: number;
  minutes: number;
  roundTrip: boolean;
  points: MapyPoint[];
  webUrl: string;
};

const coord = (point: { lon: number; lat: number }) =>
  `${point.lon},${point.lat}`;

/** Ordered points of the route: origin, stops, and the origin again for a round trip. */
export function routePoints(
  origin: MapyPoint,
  stops: MapyPoint[],
  roundTrip: boolean,
) {
  return roundTrip ? [origin, ...stops, origin] : [origin, ...stops];
}

/** Route query for api.mapy.com/v1/routing/route (key is added separately). */
export function routeQuery(points: MapyPoint[]) {
  const params = new URLSearchParams({
    start: coord(points[0]),
    end: coord(points[points.length - 1]),
    routeType: "car_fast",
    lang: "cs",
    format: "geojson",
  });
  const middle = points.slice(1, -1);
  if (middle.length) params.set("waypoints", middle.map(coord).join(";"));
  return params;
}

/** Link that opens the same route on mapy.com (no API key needed). */
export function mapyWebRouteUrl(points: MapyPoint[]) {
  const params = new URLSearchParams({
    start: coord(points[0]),
    end: coord(points[points.length - 1]),
    routeType: "car_fast",
  });
  const middle = points.slice(1, -1);
  if (middle.length) params.set("waypoints", middle.map(coord).join(";"));
  return `https://mapy.com/fnc/v1/route?${params}`;
}

/** Meters to kilometers, rounded to one decimal place. */
export const metersToKm = (meters: number) => Math.round(meters / 100) / 10;

/** Czech decimal form accepted by the distance input ("47,3"). */
export const kmInput = (km: number) => String(km).replace(".", ",");
