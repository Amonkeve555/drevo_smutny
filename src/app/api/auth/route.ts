import { NextResponse } from "next/server";
import { z } from "zod";
import { cloudEnabled, sameOrigin } from "@/server/supabase/config";
import { serverSupabase } from "@/server/supabase/client";

export async function POST(request: Request) {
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
  const client = await serverSupabase();
  if (form.get("action") === "logout") {
    const { error } = await client.auth.signOut({ scope: "local" });
    return NextResponse.redirect(
      new URL(error ? "/?authError=logout" : "/?signedOut=1", origin),
      303,
    );
  }
  const parsed = z
    .object({ email: z.email().max(254), password: z.string().min(1).max(128) })
    .safeParse({
      email: String(form.get("email") ?? "").trim(),
      password: form.get("password"),
    });
  if (!parsed.success)
    return NextResponse.redirect(
      new URL("/login?error=credentials", origin),
      303,
    );
  const { error } = await client.auth.signInWithPassword(parsed.data);
  const response = NextResponse.redirect(
    new URL(error ? "/login?error=credentials" : "/", origin),
    303,
  );
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
