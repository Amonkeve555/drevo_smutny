import {
  aiRequestSchema,
  aiStatus,
  callAiProvider,
  isLocalAiRequest,
  readAiConfig,
  type AiConfig,
} from "./provider";
const headers = { "Cache-Control": "no-store" };
let windowStart = 0,
  requests = 0;
export function takeDemoRateLimit(now = Date.now()) {
  if (now - windowStart >= 60_000) {
    windowStart = now;
    requests = 0;
  }
  return ++requests <= 6;
}
export async function handleAi(
  request: Request,
  config: AiConfig = readAiConfig(),
  fetcher: typeof fetch = fetch,
  rateLimit = takeDemoRateLimit,
): Promise<Response> {
  if (request.method === "GET")
    return Response.json(aiStatus(config), { headers });
  if (!config.enabled || !isLocalAiRequest(request))
    return Response.json(
      {
        error:
          "Živá AI je dostupná jen v místní ukázce s výslovně povoleným připojením.",
      },
      { status: 403, headers },
    );
  if (!request.headers.get("content-type")?.startsWith("application/json"))
    return Response.json(
      { error: "Neplatný požadavek." },
      { status: 400, headers },
    );
  const reader = request.body?.getReader();
  if (!reader)
    return Response.json({ error: "Chybí zadání." }, { status: 400, headers });
  let length = 0;
  const chunks: Uint8Array[] = [];
  try {
    while (true) {
      const result = await reader.read();
      if (result.done) break;
      length += result.value.byteLength;
      if (length > 8192) {
        await reader.cancel();
        return Response.json(
          { error: "Zadání je příliš dlouhé." },
          { status: 413, headers },
        );
      }
      chunks.push(result.value);
    }
    const parsed = aiRequestSchema.safeParse(
      JSON.parse(Buffer.concat(chunks).toString("utf8")),
    );
    if (!parsed.success)
      return Response.json(
        { error: "Zkontrolujte zadání. Použijte pouze ukázková data." },
        { status: 400, headers },
      );
    if (!rateLimit())
      return Response.json(
        { error: "Byl dosažen limit ukázky. Zkuste to za minutu." },
        { status: 429, headers: { ...headers, "Retry-After": "60" } },
      );
    try {
      return Response.json(
        {
          answer: await callAiProvider(parsed.data, config, fetcher),
          provider: config.provider,
        },
        { headers },
      );
    } catch {
      return Response.json(
        {
          error:
            "AI služba není dostupná. Zkuste to později; nic nebylo odesláno zákazníkovi.",
        },
        { status: 502, headers },
      );
    }
  } catch {
    return Response.json(
      { error: "Neplatný požadavek." },
      { status: 400, headers },
    );
  }
}
