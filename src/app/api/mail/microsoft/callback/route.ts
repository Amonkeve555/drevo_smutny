import { cloudEnabled } from "@/server/supabase/config";
import { cloudMailDeps } from "@/server/mail/cloud-deps";
import { finishMicrosoftSignIn } from "@/server/mail/microsoft-flow";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  if (!cloudEnabled())
    return Response.json(
      { error: "Připojení e-mailu je dostupné jen v cloudové verzi." },
      { status: 404 },
    );
  return finishMicrosoftSignIn(request, cloudMailDeps());
}
