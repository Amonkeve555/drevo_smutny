import { z } from "zod";
import { auditPageSchema, type AuditPage } from "./schema";
export interface AuditReader {
  read(
    before: number | null,
    pageSize: number,
  ): Promise<{ status: number; data: AuditPage | null }>;
}
export async function handleAuditRead(request: Request, reader: AuditReader) {
  const reply = (data: unknown, status = 200) =>
    Response.json(data, {
      status,
      headers: { "Cache-Control": "private, no-store" },
    });
  const params = new URL(request.url).searchParams;
  if (
    [...params.keys()].some((key) => key !== "before" && key !== "limit") ||
    params.getAll("before").length > 1 ||
    params.getAll("limit").length > 1
  )
    return reply({ error: "Neplatný požadavek." }, 400);
  const positive = z
    .string()
    .regex(/^[1-9][0-9]*$/)
    .transform(Number)
    .pipe(z.number().int().max(2147483647));
  const parsed = z
    .object({
      before: positive.nullable(),
      limit: positive.pipe(z.number().max(100)),
    })
    .safeParse({
      before: params.get("before"),
      limit: params.get("limit") ?? "25",
    });
  if (!parsed.success) return reply({ error: "Neplatné stránkování." }, 400);
  try {
    const result = await reader.read(parsed.data.before, parsed.data.limit);
    if (!result.data)
      return reply(
        {
          error:
            result.status === 401
              ? "Přihlaste se znovu."
              : "Historii nelze načíst. Zkuste to znovu.",
        },
        result.status,
      );
    return reply(auditPageSchema.parse(result.data));
  } catch {
    return reply({ error: "Historii nelze načíst. Zkuste to znovu." }, 503);
  }
}
