import { cloudEnabled } from "@/server/supabase/config";
import {
  readCloudWorkspace,
  saveCloudWorkspace,
} from "@/server/supabase/workspace";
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
    save: saveCloudWorkspace,
  });
}
