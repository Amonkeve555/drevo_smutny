import { z } from "zod";
import { demoSchema } from "@/demo/schema";
import { AssistantRepository } from "@/server/business/assistant-repository";
import type { DemoState } from "@/demo/schema";
import { serverSupabase } from "./client";

export const workspaceEnvelope = z.object({
  tenantId: z.uuid(),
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
    const repository = new AssistantRepository((name, args) =>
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
  reset = false,
) {
  const client = await serverSupabase();
  return new AssistantRepository((name, args) => client.rpc(name, args)).save(
    revision,
    state,
    reset,
  );
}
