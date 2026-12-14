import { z } from "zod";
import { roleSchema } from "./workspace-access";

/** Private company documents. Every byte is untrusted input; this module only validates shape and type. */
export const maxDocumentBytes = 3 * 1024 * 1024;
export const documentQuotaBytes = 50 * 1024 * 1024;
export const documentTypes = {
  "application/pdf": { label: "PDF", extensions: ["pdf"] },
  "image/png": { label: "PNG", extensions: ["png"] },
  "image/jpeg": { label: "JPEG", extensions: ["jpg", "jpeg"] },
  "text/plain": { label: "Text", extensions: ["txt"] },
  "text/csv": { label: "CSV", extensions: ["csv"] },
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": {
    label: "Word",
    extensions: ["docx"],
  },
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": {
    label: "Excel",
    extensions: ["xlsx"],
  },
} as const;
export type DocumentMediaType = keyof typeof documentTypes;
export const documentMediaTypeSchema = z.enum(
  Object.keys(documentTypes) as [DocumentMediaType, ...DocumentMediaType[]],
);
export const documentAccept = Object.values(documentTypes)
  .flatMap((t) => t.extensions.map((e) => `.${e}`))
  .join(",");
export const visibilitySchema = z.enum(["members", "owners"]);
export const visibilityLabels = {
  members: "Celý tým firmy",
  owners: "Jen vlastníci",
} as const;
export const orderIdSchema = z.string().regex(/^[A-Za-z0-9_-]{1,120}$/);

const forbiddenName = /[\u0000-\u001f\u007f/\\:*?"<>|]/;
/** Normalizes a browser-supplied name: strips any path, NFC, trims; returns null when unusable. */
export function cleanFileName(raw: string): string | null {
  const base = raw.split(/[\\/]/).pop() ?? "";
  const name = base.normalize("NFC").trim();
  if (
    !name ||
    [...name].length > 160 ||
    forbiddenName.test(name) ||
    name.startsWith(".") ||
    !/\.[A-Za-z0-9]{1,8}$/.test(name)
  )
    return null;
  return name;
}
const startsWith = (bytes: Uint8Array, prefix: number[]) =>
  bytes.length >= prefix.length && prefix.every((b, i) => bytes[i] === b);
/** Detects the allowed type from the name and verifies the leading bytes agree. */
export function detectDocumentType(
  fileName: string,
  bytes: Uint8Array,
): DocumentMediaType | null {
  const ext = fileName.toLowerCase().split(".").pop() ?? "";
  const type = (Object.keys(documentTypes) as DocumentMediaType[]).find((t) =>
    (documentTypes[t].extensions as readonly string[]).includes(ext),
  );
  if (!type || bytes.length === 0) return null;
  switch (type) {
    case "application/pdf":
      return startsWith(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d]) ? type : null;
    case "image/png":
      return startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
        ? type
        : null;
    case "image/jpeg":
      return startsWith(bytes, [0xff, 0xd8, 0xff]) ? type : null;
    case "text/plain":
    case "text/csv":
      if (bytes.includes(0)) return null;
      try {
        new TextDecoder("utf-8", { fatal: true }).decode(bytes);
        return type;
      } catch {
        return null;
      }
    default:
      return startsWith(bytes, [0x50, 0x4b, 0x03, 0x04]) ? type : null;
  }
}

export const documentSchema = z.object({
  id: z.uuid(),
  fileName: z.string(),
  mediaType: documentMediaTypeSchema,
  size: z.number().int().positive(),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  visibility: visibilitySchema,
  orderId: z.string().nullable(),
  revision: z.number().int().positive(),
  uploadedAt: z.string(),
  uploadedByMe: z.boolean(),
  canManage: z.boolean(),
});
export type CompanyDocument = z.infer<typeof documentSchema>;
export const documentActivitySchema = z.object({
  id: z.string(),
  documentId: z.uuid(),
  fileName: z.string(),
  kind: z.enum(["uploaded", "updated", "downloaded", "deleted"]),
  actorEmail: z.string().nullable(),
  recordedAt: z.string(),
});
export const documentActivityLabels = {
  uploaded: "nahrál(a)",
  updated: "upravil(a) přístup nebo vazbu",
  downloaded: "stáhl(a)",
  deleted: "smazal(a)",
} as const;
export const documentListSchema = z.object({
  items: z.array(documentSchema),
  nextBeforeId: z.uuid().nullable(),
  role: roleSchema,
  usedBytes: z.number().int().nonnegative(),
  quotaBytes: z.number().int().positive(),
  activity: z.array(documentActivitySchema),
});
export type DocumentList = z.infer<typeof documentListSchema>;
export const documentDownloadSchema = documentSchema.extend({
  content: z.string().regex(/^[A-Za-z0-9+/]*={0,2}$/),
});
export const documentDeletedSchema = z.object({
  id: z.uuid(),
  deleted: z.literal(true),
});
export const documentUploadSchema = z
  .object({
    id: z.uuid(),
    visibility: visibilitySchema,
    orderId: orderIdSchema.nullable(),
  })
  .strict();
export const documentCommandSchema = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("update"),
      id: z.uuid(),
      expectedRevision: z.number().int().min(1).max(1000),
      visibility: visibilitySchema,
      orderId: orderIdSchema.nullable(),
    })
    .strict(),
  z
    .object({
      kind: z.literal("delete"),
      id: z.uuid(),
      expectedRevision: z.number().int().min(1).max(1000),
      confirmed: z.literal(true),
    })
    .strict(),
]);
export type DocumentCommand = z.infer<typeof documentCommandSchema>;
export const formatBytes = (n: number) =>
  n < 1024
    ? `${n} B`
    : n < 1024 * 1024
      ? `${(n / 1024).toLocaleString("cs-CZ", { maximumFractionDigits: 0 })} kB`
      : `${(n / 1024 / 1024).toLocaleString("cs-CZ", { maximumFractionDigits: 1 })} MB`;
/** RFC 6266/5987 attachment header; the ASCII fallback never contains quotes or controls. */
export function attachmentDisposition(fileName: string) {
  const ascii =
    fileName
      .normalize("NFKD")
      .replace(/[^\x20-\x7e]/g, "")
      .replace(/["\\;]/g, "_")
      .trim() || "dokument";
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
}
