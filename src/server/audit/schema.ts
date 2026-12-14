import { z } from "zod";
export const auditPageSchema = z
  .object({
    items: z.array(
      z
        .object({
          revision: z.number().int().positive(),
          previous_revision: z.number().int().nonnegative(),
          actor_id: z.uuid().nullable(),
          recorded_at: z.iso.datetime({ offset: true }),
        })
        .strict(),
    ),
    nextBeforeRevision: z.number().int().positive().nullable(),
  })
  .strict();
export type AuditPage = z.infer<typeof auditPageSchema>;
