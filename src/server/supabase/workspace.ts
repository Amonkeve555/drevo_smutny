import { z } from "zod";
import { demoSchema } from "@/demo/schema";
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
  const { data, error } = await client.rpc("get_demo_workspace");
  if (error) return { status: 503 as const, data: null };
  const parsed = workspaceEnvelope.safeParse(data);
  return parsed.success
    ? { status: 200 as const, data: parsed.data }
    : { status: 503 as const, data: null };
}
