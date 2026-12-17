import {
  deliveryOrigin,
  mapyRouteRequestSchema,
  mapyWebRouteUrl,
  metersToKm,
  routePoints,
  routeLine,
  routeQuery,
  staticMapQuery,
  type MapyPoint,
} from "@/domain/mapy";
import { sameOrigin } from "@/server/supabase/config";

const api = "https://api.mapy.com/v1";

export function readMapyKey(
  env: Record<string, string | undefined> = process.env,
) {
  const key = env.MAPY_API_KEY?.trim();
  return key ? key : null;
}

class MapyError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

async function callMapy(
  fetcher: typeof fetch,
  path: string,
  params: URLSearchParams,
  key: string,
) {
  params.set("apikey", key);
  let response: Response;
  try {
    response = await fetcher(`${api}${path}?${params}`, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    throw new MapyError("Mapy.com teď neodpovídají. Zkuste to za chvíli.", 502);
  }
  if (response.status === 401 || response.status === 403)
    throw new MapyError(
      "Mapy.com odmítly API klíč. Zkontrolujte MAPY_API_KEY ve Vercelu.",
      502,
    );
  if (response.status === 429)
    throw new MapyError(
      "Vyčerpaný limit Mapy.com. Zkuste to později nebo zkontrolujte kredity.",
      429,
    );
  if (!response.ok)
    throw new MapyError(
      "Mapy.com trasu nespočítaly. Zkontrolujte adresy zastávek.",
      502,
    );
  return (await response.json()) as unknown;
}

async function geocode(
  fetcher: typeof fetch,
  key: string,
  query: string,
): Promise<MapyPoint> {
  const data = (await callMapy(
    fetcher,
    "/geocode",
    new URLSearchParams({ query, lang: "cs", limit: "1" }),
    key,
  )) as {
    items?: {
      name?: unknown;
      location?: unknown;
      position?: { lon?: unknown; lat?: unknown };
    }[];
  };
  const item = data.items?.[0];
  const lon = item?.position?.lon,
    lat = item?.position?.lat;
  if (typeof lon !== "number" || typeof lat !== "number")
    throw new MapyError(`Adresu „${query}“ Mapy.com nenašly.`, 422);
  const label = [item?.name, item?.location]
    .filter((part) => typeof part === "string" && part)
    .join(", ");
  return { query, label: label || query, lon, lat };
}

const maxImageBytes = 3_000_000;

/** Route picture from the static map API; the km result stays usable if it fails. */
async function staticMap(
  fetcher: typeof fetch,
  key: string,
  points: MapyPoint[],
  geometry: unknown,
) {
  const params = staticMapQuery(points, routeLine(geometry));
  params.set("apikey", key);
  try {
    const response = await fetcher(`${api}/static/map?${params}`, {
      headers: { Accept: "image/png" },
      signal: AbortSignal.timeout(10_000),
    });
    const type = response.headers.get("content-type") ?? "";
    if (!response.ok || !/^image\/(png|jpeg|webp)$/.test(type.split(";")[0]))
      return null;
    const bytes = Buffer.from(await response.arrayBuffer());
    if (!bytes.length || bytes.length > maxImageBytes) return null;
    return `data:${type.split(";")[0]};base64,${bytes.toString("base64")}`;
  } catch {
    return null;
  }
}

/** POST /api/maps/route: geocode stops and measure the car route from Sivice. */
export async function handleMapyRoute(
  request: Request,
  options: {
    key: string | null;
    fetcher?: typeof fetch;
    signedIn: () => Promise<boolean>;
  },
) {
  const reply = (data: unknown, status = 200) =>
    Response.json(data, {
      status,
      headers: { "Cache-Control": "private, no-store" },
    });
  if (!sameOrigin(request))
    return reply({ error: "Neplatný původ požadavku." }, 403);
  if (!request.headers.get("content-type")?.startsWith("application/json"))
    return reply({ error: "Neplatný požadavek." }, 415);
  if (!(await options.signedIn()))
    return reply({ error: "Přihlaste se znovu." }, 401);
  if (!options.key)
    return reply(
      {
        error:
          "Mapy.com nejsou nastavené. Doplňte MAPY_API_KEY ve Vercelu a nasaďte znovu.",
      },
      503,
    );
  const text = await request.text();
  if (text.length > 8000)
    return reply({ error: "Požadavek je příliš velký." }, 413);
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return reply({ error: "Neplatný požadavek." }, 400);
  }
  const parsed = mapyRouteRequestSchema.safeParse(body);
  if (!parsed.success)
    return reply({ error: "Neplatný seznam zastávek." }, 400);
  const fetcher = options.fetcher ?? fetch,
    key = options.key;
  try {
    const [origin, ...stops] = await Promise.all(
      [deliveryOrigin, ...parsed.data.places].map((place) =>
        geocode(fetcher, key, place),
      ),
    );
    const points = routePoints(origin, stops, parsed.data.roundTrip);
    const route = (await callMapy(
      fetcher,
      "/routing/route",
      routeQuery(points),
      key,
    )) as { length?: unknown; duration?: unknown; geometry?: unknown };
    if (typeof route.length !== "number" || route.length < 0)
      throw new MapyError("Mapy.com nevrátily délku trasy.", 502);
    return reply({
      km: metersToKm(route.length),
      minutes:
        typeof route.duration === "number"
          ? Math.round(route.duration / 60)
          : 0,
      roundTrip: parsed.data.roundTrip,
      points,
      webUrl: mapyWebRouteUrl(points),
      mapImage: await staticMap(fetcher, key, points, route.geometry),
    });
  } catch (error) {
    if (error instanceof MapyError)
      return reply({ error: error.message }, error.status);
    return reply({ error: "Trasu se nepodařilo spočítat." }, 502);
  }
}
