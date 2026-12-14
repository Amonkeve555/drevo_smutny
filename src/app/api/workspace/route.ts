import { z } from "zod";
import { workspaceScopeSchema } from "@/domain/workspace-access";
import { demoSchema } from "@/demo/schema";
import { cloudEnabled, sameOrigin } from "@/server/supabase/config";
import { serverSupabase } from "@/server/supabase/client";
import {
  readCloudWorkspace,
  saveCloudWorkspace,
} from "@/server/supabase/workspace";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store" };
const reply = (data: unknown, status = 200) =>
  Response.json(data, { status, headers });
const input = z
  .object({
    revision: z.number().int().nonnegative(),
    state: demoSchema,
    scope: workspaceScopeSchema,
  })
  .strict();
export async function GET() {
  if (!cloudEnabled())
    return reply({ error: "Cloudové ukládání není zapnuté." }, 404);
  const result = await readCloudWorkspace();
  return result.data
    ? reply(result.data)
    : reply(
        {
          error:
            result.status === 401
              ? "Přihlaste se znovu."
              : "Data nelze načíst. Zkuste to znovu.",
        },
        result.status,
      );
}
export async function PUT(request: Request) {
  if (!cloudEnabled())
    return reply({ error: "Cloudové ukládání není zapnuté." }, 404);
  if (!sameOrigin(request))
    return reply({ error: "Neplatný původ požadavku." }, 403);
  if (!request.headers.get("content-type")?.startsWith("application/json"))
    return reply({ error: "Neplatný požadavek." }, 415);
  const client = await serverSupabase();
  const {
    data: { user },
    error: authError,
  } = await client.auth.getUser();
  if (!user || authError || user.is_anonymous)
    return reply({ error: "Přihlaste se znovu." }, 401);
  const reader = request.body?.getReader();
  if (!reader) return reply({ error: "Chybí data." }, 400);
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const next = await reader.read();
      if (next.done) break;
      size += next.value.byteLength;
      if (size > 512_000) {
        await reader.cancel();
        return reply({ error: "Ukázková data jsou příliš velká." }, 413);
      }
      chunks.push(next.value);
    }
    const parsed = input.safeParse(
      JSON.parse(Buffer.concat(chunks).toString("utf8")),
    );
    if (!parsed.success)
      return reply({ error: "Data nejsou platná; změny nebyly uloženy." }, 400);
    const saved = await saveCloudWorkspace(
      parsed.data.revision,
      parsed.data.state,
      parsed.data.scope,
    );
    const { error } = saved;
    if (error)
      return reply(
        { error: "Data se nepodařilo uložit. Změny zůstávají na obrazovce." },
        503,
      );
    if (saved.revision === null)
      return reply(
        {
          error:
            "Data se změnila v jiném okně. Zkopírujte rozepsaný text a obnovte stránku.",
        },
        409,
      );
    return reply({ revision: saved.revision, state: saved.state });
  } catch {
    return reply({ error: "Neplatný požadavek; změny nebyly uloženy." }, 400);
  }
}
