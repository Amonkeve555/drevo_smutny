import { createHash } from "node:crypto";
import { z } from "zod";
import {
  teamCommandSchema,
  teamContextSchema,
  workspaceScopeSchema,
} from "@/domain/workspace-access";
import { cloudEnabled, sameOrigin } from "@/server/supabase/config";
import { serverSupabase } from "@/server/supabase/client";
export const dynamic = "force-dynamic";
const reply = (data: unknown, status = 200) =>
  Response.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
const actionSchema = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("create-workspace"),
      scope: workspaceScopeSchema,
      id: z.uuid(),
      name: z.string().trim().min(1).max(120),
      confirmed: z.literal(true),
    })
    .strict(),
  z
    .object({
      action: z.literal("switch"),
      scope: workspaceScopeSchema,
      targetTenant: z.uuid(),
    })
    .strict(),
  z
    .object({
      action: z.literal("manage"),
      scope: workspaceScopeSchema,
      teamRevision: z.number().int().nonnegative(),
      command: teamCommandSchema,
    })
    .strict(),
  z
    .object({
      action: z.literal("accept"),
      code: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
    })
    .strict(),
]);
async function authenticated() {
  if (!cloudEnabled()) return null;
  const client = await serverSupabase();
  const {
    data: { user },
    error,
  } = await client.auth.getUser();
  return user && !error && !user.is_anonymous ? client : null;
}
export async function GET() {
  const client = await authenticated();
  if (!client) return reply({ error: "Přihlaste se znovu." }, 401);
  const result = await client.rpc("team_context");
  const parsed = teamContextSchema.safeParse(result.data);
  return result.error || !parsed.success
    ? reply({ error: "Tým nelze načíst." }, 503)
    : reply(parsed.data);
}
export async function POST(request: Request) {
  if (!sameOrigin(request))
    return reply({ error: "Neplatný původ požadavku." }, 403);
  if (!request.headers.get("content-type")?.startsWith("application/json"))
    return reply({ error: "Neplatný požadavek." }, 415);
  const client = await authenticated();
  if (!client) return reply({ error: "Přihlaste se znovu." }, 401);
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
      if (size > 8192) {
        await reader.cancel();
        return reply({ error: "Požadavek je příliš velký." }, 413);
      }
      chunks.push(next.value);
    }
    body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    return reply({ error: "Neplatný požadavek." }, 400);
  }
  const parsed = actionSchema.safeParse(body);
  if (!parsed.success)
    return reply({ error: "Zkontrolujte zadané údaje." }, 400);
  const action = parsed.data;
  let name: string;
  let args: Record<string, unknown>;
  if (action.action === "accept") {
    name = "accept_team_invite";
    args = {
      token_hash: createHash("sha256").update(action.code).digest("hex"),
    };
  } else {
    args = {
      expected_tenant: action.scope.tenantId,
      expected_selection: action.scope.selectionVersion,
    };
    if (action.action === "create-workspace") {
      name = "create_empty_workspace";
      args.request_id = action.id;
      args.workspace_name = action.name;
      args.confirmed = action.confirmed;
    } else if (action.action === "switch") {
      name = "switch_team";
      args.target_tenant = action.targetTenant;
    } else {
      name = "manage_team";
      args.expected_team_revision = action.teamRevision;
      const command = action.command;
      if (command.kind === "invite") {
        const { code, ...rest } = command;
        args.command = {
          ...rest,
          tokenHash: createHash("sha256").update(code).digest("hex"),
        };
      } else args.command = command;
    }
  }
  const result = await client.rpc(name, args);
  if (result.error)
    return reply(
      {
        error:
          "Změnu nelze potvrdit. Ověřte oprávnění a aktuální stav týmu; pozvánka musí být platná a určená vašemu ověřenému e-mailu.",
      },
      409,
    );
  if (action.action === "accept") {
    const accepted = z.object({ tenantId: z.uuid() }).safeParse(result.data);
    return reply({
      accepted: true,
      tenantId: accepted.success ? accepted.data.tenantId : null,
    });
  }
  const context = teamContextSchema.safeParse(result.data);
  return context.success
    ? reply(context.data)
    : reply({ error: "Změnu nelze potvrdit. Načtěte tým znovu." }, 503);
}
