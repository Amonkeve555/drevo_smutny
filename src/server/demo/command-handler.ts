import { z } from "zod";
import {
  workspaceScopeSchema,
  type WorkspaceScope,
} from "@/domain/workspace-access";
import type { DemoState } from "@/demo/schema";
import { sameOrigin } from "@/server/supabase/config";
import { applyStockEffects } from "@/domain/stock";

export type DemoCommandSnapshot = {
  tenantId: string;
  selectionVersion?: number;
  role?: "owner" | "operator" | "viewer";
  revision: number;
  state: DemoState;
};
export interface DemoCommandPersistence {
  read(): Promise<{ status: number; data: DemoCommandSnapshot | null }>;
  save(
    revision: number,
    state: DemoState,
    scope?: WorkspaceScope,
  ): Promise<{ revision: number | null; error: boolean; state?: DemoState }>;
}
export async function handleDemoCommand<Command>(
  request: Request,
  persistence: DemoCommandPersistence,
  commandSchema: z.ZodType<Command>,
  apply: (state: DemoState, command: Command) => DemoState | Promise<DemoState>,
  options: { stockEffects?: boolean; skipUnchanged?: boolean } = {},
) {
  const schema = z
    .object({
      revision: z.number().int().nonnegative().max(2147483646),
      command: commandSchema,
      scope: workspaceScopeSchema.optional(),
    })
    .strict();
  const reply = (data: unknown, status = 200) =>
    Response.json(data, {
      status,
      headers: { "Cache-Control": "private, no-store" },
    });
  if (!sameOrigin(request))
    return reply({ error: "Neplatný původ požadavku." }, 403);
  if (!request.headers.get("content-type")?.startsWith("application/json"))
    return reply({ error: "Neplatný požadavek." }, 415);
  const current = await persistence.read();
  if (!current.data)
    return reply(
      {
        error:
          current.status === 401 ? "Přihlaste se znovu." : "Data nelze načíst.",
      },
      current.status,
    );
  const reader = request.body?.getReader();
  if (!reader) return reply({ error: "Chybí požadovaná změna." }, 400);
  const chunks: Uint8Array[] = [];
  let size = 0;
  let parsed: z.infer<typeof schema>;
  try {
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
    const result = schema.safeParse(
      JSON.parse(Buffer.concat(chunks).toString("utf8")),
    );
    if (!result.success)
      return reply({ error: "Zkontrolujte zadané údaje." }, 400);
    parsed = result.data;
  } catch {
    return reply({ error: "Neplatný požadavek." }, 400);
  }
  if (current.data.role === "viewer")
    return reply({ error: "Máte přístup pouze pro čtení." }, 403);
  if (
    current.data.selectionVersion !== undefined &&
    (!parsed.scope ||
      parsed.scope.tenantId !== current.data.tenantId ||
      parsed.scope.selectionVersion !== current.data.selectionVersion)
  )
    return reply({ error: "Firma se změnila. Obnovte stránku." }, 409);
  if (parsed.revision !== current.data.revision)
    return reply({ error: "Data se změnila. Obnovte stránku." }, 409);
  let state: DemoState;
  try {
    state = await apply(current.data.state, parsed.command);
    // Stock ledger: receipts, dispatch issues and balance edits (not resets).
    if (options.stockEffects !== false)
      state = applyStockEffects(current.data.state, state);
  } catch (error) {
    return reply(
      {
        error:
          error instanceof Error && !("issues" in error)
            ? error.message
            : "Zkontrolujte zadané údaje.",
      },
      400,
    );
  }
  // A command that returns the very same state object changed nothing: no save, same revision.
  if (options.skipUnchanged && state === current.data.state)
    return reply({ state, revision: current.data.revision });
  const saved = await persistence.save(parsed.revision, state, parsed.scope);
  if (saved.error)
    return reply({ error: "Změnu se nepodařilo potvrdit." }, 503);
  if (saved.revision === null)
    return reply({ error: "Data se změnila. Obnovte stránku." }, 409);
  return reply({ state: saved.state ?? state, revision: saved.revision });
}
