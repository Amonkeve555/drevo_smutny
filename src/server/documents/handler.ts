import { z } from "zod";
import { sameOrigin } from "@/server/supabase/config";
import {
  workspaceScopeSchema,
  type WorkspaceScope,
} from "@/domain/workspace-access";
import {
  attachmentDisposition,
  cleanFileName,
  detectDocumentType,
  documentCommandSchema,
  documentUploadSchema,
  maxDocumentBytes,
  orderIdSchema,
  type CompanyDocument,
  type DocumentCommand,
  type DocumentList,
} from "@/domain/documents";
import { DocumentError, type DocumentUpload } from "./repository";
export interface DocumentAccess {
  authorize(): Promise<boolean>;
  list(
    scope: WorkspaceScope,
    orderId: string | null,
    before: string | null,
    limit: number,
  ): Promise<DocumentList>;
  download(
    scope: WorkspaceScope,
    id: string,
  ): Promise<{ meta: CompanyDocument; bytes: Uint8Array }>;
  upload(scope: WorkspaceScope, upload: DocumentUpload): Promise<unknown>;
  mutate(scope: WorkspaceScope, command: DocumentCommand): Promise<unknown>;
}
const reply = (data: unknown, status = 200) =>
  Response.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
const failure = (error: unknown) =>
  error instanceof DocumentError && error.code === "quota"
    ? reply({ error: "Firma vyčerpala prostor pro dokumenty (50 MB)." }, 409)
    : error instanceof DocumentError && error.code === "unsupported"
      ? reply({ error: "Tento typ nebo obsah souboru není povolený." }, 415)
      : reply(
          {
            error:
              "Změnu nelze potvrdit. Ověřte aktuální firmu, oprávnění a verzi dokumentu.",
          },
          409,
        );
/** Reads at most `limit` bytes; larger bodies are rejected without buffering them. */
async function readLimited(request: Request, limit: number) {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > limit) return null;
  const reader = request.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const next = await reader.read();
    if (next.done) break;
    size += next.value.byteLength;
    if (size > limit) {
      await reader.cancel();
      return null;
    }
    chunks.push(next.value);
  }
  return new Uint8Array(Buffer.concat(chunks));
}
export async function handleDocuments(
  request: Request,
  access: DocumentAccess,
) {
  const type = request.headers.get("content-type") ?? "";
  if (!["GET", "POST"].includes(request.method))
    return reply({ error: "Nepodporovaný požadavek." }, 405);
  if (request.method === "POST" && !sameOrigin(request))
    return reply({ error: "Neplatný původ požadavku." }, 403);
  if (
    request.method === "POST" &&
    !type.startsWith("application/json") &&
    !type.startsWith("multipart/form-data")
  )
    return reply({ error: "Neplatný požadavek." }, 415);
  try {
    if (!(await access.authorize()))
      return reply({ error: "Přihlaste se znovu." }, 401);
  } catch {
    return reply(
      { error: "Ověření účtu není dostupné. Zkuste to znovu." },
      503,
    );
  }
  if (request.method === "GET") {
    const params = new URL(request.url).searchParams;
    if (
      [...params.keys()].some(
        (k) =>
          !["id", "order", "before", "limit"].includes(k) ||
          params.getAll(k).length > 1,
      ) ||
      (params.has("id") &&
        (params.has("before") || params.has("limit") || params.has("order")))
    )
      return reply({ error: "Neplatný požadavek." }, 400);
    const scope = workspaceScopeSchema.safeParse({
      tenantId: request.headers.get("x-workspace-id"),
      selectionVersion: Number(request.headers.get("x-workspace-selection")),
    });
    const query = z
      .object({
        id: z.uuid().nullable(),
        order: orderIdSchema.nullable(),
        before: z.uuid().nullable(),
        limit: z
          .string()
          .regex(/^[1-9][0-9]*$/)
          .transform(Number)
          .pipe(z.number().int().max(50)),
      })
      .safeParse({
        id: params.get("id"),
        order: params.get("order"),
        before: params.get("before"),
        limit: params.get("limit") ?? "25",
      });
    if (!scope.success || !query.success)
      return reply({ error: "Firma nebo výběr nejsou platné." }, 400);
    try {
      if (!query.data.id)
        return reply(
          await access.list(
            scope.data,
            query.data.order,
            query.data.before,
            query.data.limit,
          ),
        );
      const { meta, bytes } = await access.download(scope.data, query.data.id);
      // Stored bytes are untrusted: never render inline, never sniff, sandbox if opened directly.
      return new Response(Buffer.from(bytes), {
        headers: {
          "Content-Type": meta.mediaType.startsWith("text/")
            ? `${meta.mediaType}; charset=utf-8`
            : meta.mediaType,
          "Content-Length": String(bytes.byteLength),
          "Content-Disposition": attachmentDisposition(meta.fileName),
          "X-Content-Type-Options": "nosniff",
          "Content-Security-Policy": "default-src 'none'; sandbox",
          "Cache-Control": "private, no-store",
        },
      });
    } catch {
      return reply(
        { error: "Dokument nelze načíst. Ověřte aktuální firmu a oprávnění." },
        409,
      );
    }
  }
  const body = await readLimited(
    request,
    type.startsWith("multipart/") ? maxDocumentBytes + 64 * 1024 : 16000,
  ).catch(() => undefined);
  if (body === null)
    return reply({ error: "Soubor je větší než povolené 3 MB." }, 413);
  if (!body) return reply({ error: "Neplatný požadavek." }, 400);
  if (type.startsWith("application/json")) {
    let json: unknown;
    try {
      json = JSON.parse(Buffer.from(body).toString("utf8"));
    } catch {
      return reply({ error: "Neplatný požadavek." }, 400);
    }
    const parsed = z
      .object({ scope: workspaceScopeSchema, command: documentCommandSchema })
      .strict()
      .safeParse(json);
    if (!parsed.success)
      return reply({ error: "Zkontrolujte zadané údaje." }, 400);
    try {
      return reply(await access.mutate(parsed.data.scope, parsed.data.command));
    } catch (error) {
      return failure(error);
    }
  }
  let form: FormData;
  try {
    form = await new Request("http://local/", {
      method: "POST",
      headers: { "content-type": type },
      body: Buffer.from(body),
    }).formData();
  } catch {
    return reply({ error: "Neplatný požadavek." }, 400);
  }
  const allowed = [
    "tenantId",
    "selectionVersion",
    "id",
    "visibility",
    "orderId",
    "file",
  ];
  if (
    [...form.keys()].some(
      (k) => !allowed.includes(k) || form.getAll(k).length > 1,
    )
  )
    return reply({ error: "Neplatný požadavek." }, 400);
  const text = (k: string) => {
    const v = form.get(k);
    return typeof v === "string" ? v : null;
  };
  const scope = workspaceScopeSchema.safeParse({
    tenantId: text("tenantId"),
    selectionVersion: Number(text("selectionVersion")),
  });
  const meta = documentUploadSchema.safeParse({
    id: text("id"),
    visibility: text("visibility"),
    orderId: text("orderId") || null,
  });
  const file = form.get("file");
  if (!scope.success || !meta.success || !(file instanceof File))
    return reply({ error: "Zkontrolujte zadané údaje." }, 400);
  if (file.size < 1 || file.size > maxDocumentBytes)
    return reply(
      {
        error:
          file.size < 1
            ? "Soubor je prázdný."
            : "Soubor je větší než povolené 3 MB.",
      },
      413,
    );
  const fileName = cleanFileName(file.name);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const mediaType = fileName ? detectDocumentType(fileName, bytes) : null;
  if (!fileName || !mediaType)
    return reply(
      {
        error:
          "Povolené jsou PDF, PNG, JPEG, TXT, CSV, DOCX a XLSX se shodným obsahem a názvem bez zvláštních znaků.",
      },
      415,
    );
  try {
    return reply(
      await access.upload(scope.data, {
        ...meta.data,
        fileName,
        mediaType,
        content: bytes,
      }),
    );
  } catch (error) {
    return failure(error);
  }
}
