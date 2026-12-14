import { cloudEnabled } from "@/server/supabase/config";
import {
  readCloudWorkspace,
  saveCloudWorkspace,
} from "@/server/supabase/workspace";
import { handleSettingsCommand } from "@/server/settings/handler";
export const dynamic = "force-dynamic";
export async function POST(request: Request) {
  if (!cloudEnabled())
    return Response.json(
      { error: "Cloudová ukázka není zapnutá." },
      { status: 404 },
    );
  return handleSettingsCommand(request, {
    read: readCloudWorkspace,
    save: (revision, state, scope) =>
      saveCloudWorkspace(revision, state, scope, true),
  });
}
