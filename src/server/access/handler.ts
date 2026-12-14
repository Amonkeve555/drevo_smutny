import { z } from "zod";
import { sameOrigin } from "@/server/supabase/config";
import {
  workspaceScopeSchema,
  type WorkspaceScope,
} from "@/domain/workspace-access";
import {
  accessCommandSchema,
  type AccessCommand,
  type AccessReview,
} from "@/domain/access-review";
export interface AccessReviewAccess {
  authorize(): Promise<boolean>;
  get(scope: WorkspaceScope): Promise<AccessReview>;
  mutate(scope: WorkspaceScope, command: AccessCommand): Promise<AccessReview>;
}
const reply = (data: unknown, status = 200) =>
  Response.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
export async function handleAccessReview(
  request: Request,
  access: AccessReviewAccess,
) {
  if (!["GET", "POST"].includes(request.method))
    return reply({ error: "Nepodporovaný požadavek." }, 405);
  if (request.method === "POST" && !sameOrigin(request))
    return reply({ error: "Neplatný původ požadavku." }, 403);
  if (
    request.method === "POST" &&
    !request.headers.get("content-type")?.startsWith("application/json")
  )
    return reply({ error: "Neplatný požadavek." }, 415);
  try {
    if (!(await access.authorize()))
      return reply({ error: "Přihlaste se znovu." }, 401);
  } catch {
    return reply(
      { error: "Ověření účtu není dostupné. Zkuste to znovu." },
      503,
    );
  }
  if (request.method === "GET") {
    if (new URL(request.url).search)
      return reply({ error: "Neplatný požadavek." }, 400);
    const scope = workspaceScopeSchema.safeParse({
      tenantId: request.headers.get("x-workspace-id"),
      selectionVersion: Number(request.headers.get("x-workspace-selection")),
    });
    if (!scope.success)
      return reply({ error: "Firma nebo výběr nejsou platné." }, 400);
    try {
      return reply(await access.get(scope.data));
    } catch {
      return reply(
        {
          error:
            "Přehled nelze načíst. Revizi přístupů vidí jen vlastník aktuální firmy.",
        },
        409,
      );
    }
  }
  const text = await request.text().catch(() => null);
  if (text === null || text.length > 8000)
    return reply({ error: "Neplatný požadavek." }, 400);
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return reply({ error: "Neplatný požadavek." }, 400);
  }
  const parsed = z
    .object({ scope: workspaceScopeSchema, command: accessCommandSchema })
    .strict()
    .safeParse(body);
  if (!parsed.success)
    return reply({ error: "Zkontrolujte zadané údaje." }, 400);
  try {
    return reply(await access.mutate(parsed.data.scope, parsed.data.command));
  } catch {
    return reply(
      {
        error:
          "Změnu nelze potvrdit. Tým nebo podklady se mezitím změnily; načtěte přehled znovu a zkontrolujte ho.",
      },
      409,
    );
  }
}
