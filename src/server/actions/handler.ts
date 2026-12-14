import { z } from "zod";
import { sameOrigin } from "@/server/supabase/config";
import {
  workspaceScopeSchema,
  type WorkspaceScope,
} from "@/domain/workspace-access";
import {
  actionCommandSchema,
  type ActionCommand,
  type ActionList,
  type ActionProposal,
} from "@/domain/action-approvals";
export interface ActionAccess {
  authorize(): Promise<boolean>;
  list(
    scope: WorkspaceScope,
    before: string | null,
    limit: number,
  ): Promise<ActionList>;
  get(scope: WorkspaceScope, id: string): Promise<ActionProposal>;
  mutate(
    scope: WorkspaceScope,
    command: ActionCommand,
  ): Promise<ActionProposal>;
}
const reply = (data: unknown, status = 200) =>
  Response.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
export async function handleActions(request: Request, access: ActionAccess) {
  if (request.method === "POST" && !sameOrigin(request))
    return reply({ error: "Neplatný původ požadavku." }, 403);
  if (
    request.method === "POST" &&
    !request.headers.get("content-type")?.startsWith("application/json")
  )
    return reply({ error: "Neplatný požadavek." }, 415);
  if (!["GET", "POST"].includes(request.method))
    return reply({ error: "Nepodporovaný požadavek." }, 405);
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
    const params = new URL(request.url).searchParams;
    if (
      [...params.keys()].some(
        (k) =>
          !["id", "before", "limit"].includes(k) || params.getAll(k).length > 1,
      ) ||
      (params.has("id") && (params.has("before") || params.has("limit")))
    )
      return reply({ error: "Neplatný požadavek." }, 400);
    const scope = workspaceScopeSchema.safeParse({
      tenantId: request.headers.get("x-workspace-id"),
      selectionVersion: Number(request.headers.get("x-workspace-selection")),
    });
    const query = z
      .object({
        id: z.uuid().nullable(),
        before: z.uuid().nullable(),
        limit: z
          .string()
          .regex(/^[1-9][0-9]*$/)
          .transform(Number)
          .pipe(z.number().int().max(25)),
      })
      .safeParse({
        id: params.get("id"),
        before: params.get("before"),
        limit: params.get("limit") ?? "20",
      });
    if (!scope.success || !query.success)
      return reply({ error: "Firma nebo výběr nejsou platné." }, 400);
    try {
      return reply(
        query.data.id
          ? await access.get(scope.data, query.data.id)
          : await access.list(scope.data, query.data.before, query.data.limit),
      );
    } catch {
      return reply(
        { error: "Stav nelze načíst. Ověřte aktuální firmu a oprávnění." },
        409,
      );
    }
  }
  const reader = request.body?.getReader();
  if (!reader) return reply({ error: "Chybí změna." }, 400);
  let body: unknown;
  try {
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const next = await reader.read();
      if (next.done) break;
      size += next.value.byteLength;
      if (size > 64000) {
        await reader.cancel();
        return reply({ error: "Požadavek je příliš velký." }, 413);
      }
      chunks.push(next.value);
    }
    body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    return reply({ error: "Neplatný požadavek." }, 400);
  }
  const parsed = z
    .object({ scope: workspaceScopeSchema, command: actionCommandSchema })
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
          "Změnu nelze potvrdit. Zkontrolujte aktuální verzi, firmu a oprávnění. Rozepsaný text si před načtením zkopírujte.",
      },
      409,
    );
  }
}
