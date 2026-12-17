import { z } from "zod";

/** Default departure point (the demo yard in Sivice); companies can set their own. */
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
    /** Departure point; the demo yard when missing. */
    origin: z.string().trim().min(1).max(200).optional(),
  })
  .strict();
export type MapyRouteRequest = z.infer<typeof mapyRouteRequestSchema>;

/** Address autocomplete: at least 3 characters, Mapy.com caps queries at 150. */
export const mapySuggestRequestSchema = z
  .object({ query: z.string().trim().min(3).max(150) })
  .strict();
export type MapySuggestRequest = z.infer<typeof mapySuggestRequestSchema>;
export type MapySuggestion = {
  name: string;
  location: string;
  zip: string;
  /** Text put into the address field, e.g. "Masarykova 1, 602 00 Brno". */
  value: string;
};
/** "Masarykova 1" + "Brno-město, Česko" + "602 00" → "Masarykova 1, 602 00 Brno-město". */
export function suggestionValue(name: string, location: string, zip: string) {
  const place = location
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part && part !== "Česko")[0];
  if (!place || place === name) return name;
  return `${name}, ${zip ? `${zip} ` : ""}${place}`;
}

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
  /** PNG of the route as a data URL, or null when the map image failed. */
  mapImage: string | null;
};
/** Proposed visiting order from /api/maps/optimize (indices into the sent places). */
export type MapyOptimizeResult = {
  order: number[];
  km: number;
  minutes: number;
  savedMinutes: number;
  roundTrip: boolean;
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

type Coord = [number, number];

/** LineString coordinates from a Mapy.com geojson route (geometry is a Feature). */
export function routeLine(geometry: unknown): Coord[] {
  const feature = geometry as {
    geometry?: { type?: unknown; coordinates?: unknown };
  } | null;
  const coordinates = feature?.geometry?.coordinates;
  if (!Array.isArray(coordinates)) return [];
  return coordinates.filter(
    (pair): pair is Coord =>
      Array.isArray(pair) &&
      typeof pair[0] === "number" &&
      typeof pair[1] === "number" &&
      Number.isFinite(pair[0]) &&
      Number.isFinite(pair[1]),
  );
}

/** Perpendicular distance of p from segment a–b in degrees (fine for a map preview). */
function offset(p: Coord, a: Coord, b: Coord) {
  const dx = b[0] - a[0],
    dy = b[1] - a[1];
  const length = dx * dx + dy * dy;
  const t = length
    ? Math.max(
        0,
        Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / length),
      )
    : 0;
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

function douglasPeucker(line: Coord[], tolerance: number) {
  const keep = new Uint8Array(line.length);
  keep[0] = keep[line.length - 1] = 1;
  const stack: [number, number][] = [[0, line.length - 1]];
  while (stack.length) {
    const [start, end] = stack.pop()!;
    let worst = 0,
      index = -1;
    for (let i = start + 1; i < end; i++) {
      const distance = offset(line[i], line[start], line[end]);
      if (distance > worst) {
        worst = distance;
        index = i;
      }
    }
    if (index > 0 && worst > tolerance) {
      keep[index] = 1;
      stack.push([start, index], [index, end]);
    }
  }
  return line.filter((_, i) => keep[i]);
}

/** Simplifies a route to at most `limit` points so it fits into a static map URL. */
export function simplifyLine(line: Coord[], limit = 120): Coord[] {
  if (line.length <= limit) return line;
  let tolerance = 0.0005,
    result = douglasPeucker(line, tolerance);
  while (result.length > limit) {
    tolerance *= 2;
    result = douglasPeucker(line, tolerance);
  }
  return result;
}

const fixed = (value: number) => Number(value.toFixed(5));

/** Static map query (api.mapy.com/v1/static/map) showing the route and numbered stops. */
export function staticMapQuery(points: MapyPoint[], line: Coord[]) {
  const all: Coord[] = [
    ...points.map((point) => [point.lon, point.lat] as Coord),
    ...line,
  ];
  const lons = all.map((pair) => pair[0]),
    lats = all.map((pair) => pair[1]);
  const params = new URLSearchParams({
    width: "640",
    height: "400",
    scale: "2",
    mapset: "basic",
    format: "png",
    padding: "40",
    lang: "cs",
  });
  // Two lon/lat pairs are the corners of the area; zoom is computed by Mapy.com.
  params.append("lon", String(fixed(Math.min(...lons))));
  params.append("lat", String(fixed(Math.min(...lats))));
  params.append("lon", String(fixed(Math.max(...lons))));
  params.append("lat", String(fixed(Math.max(...lats))));
  const path = simplifyLine(line)
    .map((pair) => `${fixed(pair[0])},${fixed(pair[1])}`)
    .join(";");
  if (path) params.append("shapes", `color:#4f46e5;width:4;path:[(${path})]`);
  const [origin, ...rest] = points;
  const stops =
    points.length > 1 && points[points.length - 1] === origin
      ? rest.slice(0, -1)
      : rest;
  params.append(
    "markers",
    `color:#111827;size:normal;label:S;${coord(origin)}`,
  );
  stops.forEach((stop, index) =>
    params.append(
      "markers",
      `color:#c2410c;size:normal;label:${index + 1};${coord(stop)}`,
    ),
  );
  return params;
}

/**
 * Exact shortest visiting order (Held–Karp) for node 0 = origin and nodes
 * 1..n = stops; with `roundTrip` the route returns to the origin. Returns the
 * stop nodes in visiting order. Fine for n ≤ 15 (≈ 7 M steps).
 */
export function bestOrder(cost: number[][], roundTrip: boolean): number[] {
  const n = cost.length - 1;
  if (n <= 1) return n === 1 ? [1] : [];
  const full = (1 << n) - 1;
  const best = new Float64Array((full + 1) * n).fill(Infinity);
  const prev = new Int8Array((full + 1) * n).fill(-1);
  for (let i = 0; i < n; i++) best[(1 << i) * n + i] = cost[0][i + 1];
  for (let mask = 1; mask <= full; mask++)
    for (let last = 0; last < n; last++) {
      const value = best[mask * n + last];
      if (!(mask & (1 << last)) || value === Infinity) continue;
      for (let next = 0; next < n; next++) {
        if (mask & (1 << next)) continue;
        const nextMask = mask | (1 << next);
        const candidate = value + cost[last + 1][next + 1];
        if (candidate < best[nextMask * n + next]) {
          best[nextMask * n + next] = candidate;
          prev[nextMask * n + next] = last;
        }
      }
    }
  let end = 0,
    total = Infinity;
  for (let last = 0; last < n; last++) {
    const value = best[full * n + last] + (roundTrip ? cost[last + 1][0] : 0);
    if (value < total) {
      total = value;
      end = last;
    }
  }
  const order: number[] = [];
  let mask = full,
    node = end;
  while (node >= 0) {
    order.unshift(node + 1);
    const before = prev[mask * n + node];
    mask &= ~(1 << node);
    node = before;
  }
  return order;
}
