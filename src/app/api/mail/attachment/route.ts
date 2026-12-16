import { cloudEnabled } from "@/server/supabase/config";
import { handleMailAttachment } from "@/server/mail/handler";
import { cloudMailDeps } from "@/server/mail/cloud-deps";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Lists or downloads an attachment of a synchronized message (read from the mailbox). */
export async function GET(request: Request) {
  if (!cloudEnabled())
    return Response.json(
      { error: "Připojení e-mailu je dostupné jen v cloudové verzi." },
      { status: 404 },
    );
  return handleMailAttachment(request, cloudMailDeps());
}
