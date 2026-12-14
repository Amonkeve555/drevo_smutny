import { cloudEnabled } from "@/server/supabase/config";
import { serverSupabase } from "@/server/supabase/client";
import { handleAuditRead } from "@/server/audit/handler";
import { auditPageSchema } from "@/server/audit/schema";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  if (!cloudEnabled())
    return Response.json(
      { error: "Cloudová ukázka není zapnutá." },
      { status: 404, headers: { "Cache-Control": "private, no-store" } },
    );
  return handleAuditRead(request, {
    async read(before, pageSize) {
      const client = await serverSupabase();
      const {
        data: { user },
        error,
      } = await client.auth.getUser();
      if (!user || error || user.is_anonymous)
        return { status: 401, data: null };
      const result = await client.rpc("list_workspace_audit", {
        before_revision: before,
        page_size: pageSize,
      });
      if (result.error) return { status: 503, data: null };
      return { status: 200, data: auditPageSchema.parse(result.data) };
    },
  });
}
