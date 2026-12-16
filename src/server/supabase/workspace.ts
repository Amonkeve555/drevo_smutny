import { z } from "zod";
import {
  workspaceScopeSchema,
  roleSchema,
  type WorkspaceScope,
} from "@/domain/workspace-access";
import { demoSchema } from "@/demo/schema";
import { TeamRepository } from "@/server/business/team-repository";
import type { DemoState } from "@/demo/schema";
import { serverSupabase } from "./client";

export const workspaceEnvelope = z.object({
  ...workspaceScopeSchema.shape,
  role: roleSchema,
  workspaceName: z.string(),
  workspaceKind: z.enum(["demo", "empty"]).default("demo"),
  revision: z.number().int().nonnegative(),
  state: demoSchema,
});

export async function readCloudWorkspace() {
  const client = await serverSupabase();
  const {
    data: { user },
    error: authError,
  } = await client.auth.getUser();
  if (!user || authError || user.is_anonymous)
    return { status: 401 as const, data: null };
  try {
    const repository = new TeamRepository((name, args) =>
      client.rpc(name, args),
    );
    const data = await repository.load();
    const parsed = workspaceEnvelope.safeParse(data);
    return parsed.success
      ? { status: 200 as const, data: parsed.data }
      : { status: 503 as const, data: null };
  } catch {
    return { status: 503 as const, data: null };
  }
}
export async function saveCloudWorkspace(
  revision: number,
  state: DemoState,
  scope?: WorkspaceScope,
  /** `true` = reviewed reset; `{ base }` = the stored state, so only changes are sent. */
  options: boolean | { base?: DemoState } = false,
) {
  if (!scope) return { revision: null, error: true };
  const client = await serverSupabase();
  return new TeamRepository((name, args) => client.rpc(name, args)).save(
    revision,
    state,
    scope,
    options === true,
    typeof options === "object" ? options.base : undefined,
  );
}
