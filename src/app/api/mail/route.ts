import { cloudEnabled } from "@/server/supabase/config";
import { handleMailCommand, handleMailStatus } from "@/server/mail/handler";
import { cloudMailDeps } from "@/server/mail/cloud-deps";
import { callbackUrl } from "@/server/mail/microsoft-flow";
import {
  MAX_REPLY_BYTES,
  MAX_REPLY_FILES,
  safeFileName,
} from "@/domain/mail-sync";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const unavailable = () =>
  Response.json(
    { error: "Připojení e-mailu je dostupné jen v cloudové verzi." },
    { status: 404 },
  );

export async function GET(request: Request) {
  if (!cloudEnabled()) return unavailable();
  return handleMailStatus(cloudMailDeps(), callbackUrl(request));
}
export async function POST(request: Request) {
  if (!cloudEnabled()) return unavailable();
  if (!request.headers.get("content-type")?.startsWith("multipart/form-data"))
    return handleMailCommand(request, cloudMailDeps());
  // A reply with files: the JSON command travels as a form field next to the files.
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > MAX_REPLY_BYTES + 200_000)
    return Response.json(
      { error: "Přílohy jsou příliš velké." },
      { status: 413 },
    );
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return Response.json({ error: "Neplatný požadavek." }, { status: 400 });
  }
  const command = form.get("request");
  const uploads = form.getAll("files");
  if (
    typeof command !== "string" ||
    uploads.length > MAX_REPLY_FILES ||
    uploads.some((file) => !(file instanceof File))
  )
    return Response.json({ error: "Neplatný požadavek." }, { status: 400 });
  const files = await Promise.all(
    (uploads as File[]).map(async (file) => ({
      name: safeFileName(file.name),
      content: Buffer.from(await file.arrayBuffer()),
    })),
  );
  if (
    files.reduce((sum, file) => sum + file.content.length, 0) > MAX_REPLY_BYTES
  )
    return Response.json(
      { error: "Přílohy jsou příliš velké." },
      { status: 413 },
    );
  const headers = new Headers(request.headers);
  headers.set("content-type", "application/json");
  headers.delete("content-length");
  return handleMailCommand(
    new Request(request.url, { method: "POST", headers, body: command }),
    cloudMailDeps(),
    files,
  );
}
