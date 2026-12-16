import { cloudEnabled, sameOrigin } from "./config";

export async function readAuthForm(request: Request) {
  if (!cloudEnabled())
    return new Response("Přihlášení není zapnuté.", { status: 404 });
  if (!sameOrigin(request))
    return new Response("Neplatný původ požadavku.", { status: 403 });
  if (Number(request.headers.get("content-length") ?? 0) > 4096)
    return new Response(null, { status: 413 });
  const origin = request.headers.get("origin")!;
  if (
    !request.headers
      .get("content-type")
      ?.startsWith("application/x-www-form-urlencoded")
  )
    return new Response("Neplatný požadavek.", { status: 415 });
  const reader = request.body?.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  if (reader) {
    while (true) {
      const next = await reader.read();
      if (next.done) break;
      length += next.value.byteLength;
      if (length > 4096) {
        await reader.cancel();
        return new Response(null, { status: 413 });
      }
      chunks.push(next.value);
    }
  }
  const form = new URLSearchParams(Buffer.concat(chunks).toString("utf8"));
  return { origin, form };
}
