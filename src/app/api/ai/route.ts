import { handleAi } from "@/server/ai/handler";
import { readAiConfig } from "@/server/ai/provider";
import { readCloudWorkspace } from "@/server/supabase/workspace";
import { serverSupabase } from "@/server/supabase/client";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
const hosted = {
  read: readCloudWorkspace,
  async takeQuota(
    scope: { tenantId: string; selectionVersion: number },
    task: "chat" | "reply",
  ) {
    const client = await serverSupabase();
    const { data, error } = await client.rpc("take_ai_quota", {
      expected_tenant: scope.tenantId,
      expected_selection: scope.selectionVersion,
      task,
    });
    if (error || !data || typeof data !== "object") throw new Error("quota");
    const result = data as { allowed?: unknown; reason?: unknown };
    return result.allowed === true
      ? { allowed: true as const }
      : { allowed: false as const, reason: String(result.reason ?? "minute") };
  },
};
export const GET = (request: Request) => handleAi(request);
export const POST = (request: Request) =>
  handleAi(request, readAiConfig(), fetch, undefined, hosted);
