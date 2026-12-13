import { cloudEnabled } from "@/server/supabase/config";
import { readCloudWorkspace } from "@/server/supabase/workspace";
import { serverSupabase } from "@/server/supabase/client";
import { handleInventoryCommand } from "@/server/inventory/handler";
export const dynamic = "force-dynamic";
export async function POST(request: Request) {
  if (!cloudEnabled())
    return Response.json(
      { error: "Cloudová ukázka není zapnutá." },
      { status: 404 },
    );
  return handleInventoryCommand(request, {
    read: readCloudWorkspace,
    async save(revision, state) {
      const client = await serverSupabase();
      // The database RPC rechecks membership and atomically compares the revision at execution.
      const { data, error } = await client.rpc("save_demo_workspace", {
        expected_revision: revision,
        next_state: state,
      });
      return { revision: data, error: !!error };
    },
  });
}
