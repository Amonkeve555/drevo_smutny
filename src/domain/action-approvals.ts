import { z } from "zod";
export const actionPayloadSchema = z
  .object({
    sender: z.email().max(320),
    recipient: z.email().max(320),
    subject: z
      .string()
      .min(1)
      .max(200)
      .refine((v) => !!v.trim() && !/[\r\n]/.test(v)),
    body: z
      .string()
      .min(1)
      .max(10000)
      .refine((v) => !!v.trim()),
  })
  .strict();
export type ActionPayload = z.infer<typeof actionPayloadSchema>;
const base = {
  id: z.uuid(),
  expectedVersion: z.number().int().min(1).max(100),
};
const reviewed = {
  ...base,
  expectedHash: z.string().regex(/^[a-f0-9]{64}$/),
  confirmed: z.literal(true),
};
export const actionCommandSchema = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("create"),
      id: z.uuid(),
      payload: actionPayloadSchema,
    })
    .strict(),
  z
    .object({ kind: z.literal("edit"), ...base, payload: actionPayloadSchema })
    .strict(),
  z.object({ kind: z.literal("approve"), ...reviewed }).strict(),
  z.object({ kind: z.literal("simulate"), ...reviewed }).strict(),
  z.object({ kind: z.literal("reconcile"), ...reviewed }).strict(),
  z.object({ kind: z.literal("cancel"), ...reviewed }).strict(),
]);
export type ActionCommand = z.infer<typeof actionCommandSchema>;
export const actionStatusSchema = z.enum([
  "draft",
  "queued",
  "running",
  "failed",
  "uncertain",
  "simulated",
  "cancelled",
  "expired",
  "blocked",
]);
export const actionStatusLabels = {
  draft: "Koncept",
  queued: "Ve frontě",
  running: "Probíhá simulace",
  failed: "Pokus selhal",
  uncertain: "Výsledek je potřeba ověřit",
  simulated: "Simulace dokončena",
  cancelled: "Zrušeno",
  expired: "Schválení vypršelo",
  blocked: "Oprávnění bylo odebráno",
};
export const actionProposalSchema = z.object({
  id: z.uuid(),
  version: z.number().int().positive(),
  createdAt: z.string(),
  revisions: z
    .array(
      z.object({
        version: z.number().int().positive(),
        connector: z.literal("simulation-mail"),
        payload: actionPayloadSchema,
        hash: z.string().regex(/^[a-f0-9]{64}$/),
        createdAt: z.string(),
        approval: z
          .object({
            actorId: z.uuid(),
            approvedAt: z.string(),
            expiresAt: z.string(),
          })
          .nullable(),
        job: z
          .object({
            status: actionStatusSchema.exclude(["draft"]),
            reason: z.string().nullable(),
            attempts: z.number().int().min(0).max(3),
            leaseExpiresAt: z.string().nullable().default(null),
            nextAttemptAt: z.string().nullable().default(null),
            finishedAt: z.string().nullable(),
          })
          .nullable(),
      }),
    )
    .min(1)
    .max(100),
  attemptHistory: z
    .array(
      z.object({
        version: z.number().int(),
        attempt: z.number().int(),
        outcome: z.enum([
          "running",
          "simulated",
          "failed",
          "uncertain",
          "stopped",
        ]),
        reason: z.string().nullable(),
        startedAt: z.string(),
        finishedAt: z.string().nullable(),
      }),
    )
    .default([]),
  events: z.array(
    z.object({
      id: z.string(),
      version: z.number().int(),
      kind: z.enum([
        "created",
        "edited",
        "approved-queued",
        "simulated",
        "cancelled",
        "expired",
        "blocked",
        "started",
        "retry-scheduled",
        "retry-exhausted",
        "uncertain",
        "reconciled",
      ]),
      actorId: z.uuid(),
      recordedAt: z.string(),
    }),
  ),
});
export type ActionProposal = z.infer<typeof actionProposalSchema>;
export const actionListSchema = z.object({
  items: z.array(
    z.object({
      id: z.uuid(),
      version: z.number().int(),
      subject: z.string(),
      recipient: z.string(),
      status: actionStatusSchema,
      createdAt: z.string(),
    }),
  ),
  nextBeforeId: z.uuid().nullable(),
});
export type ActionList = z.infer<typeof actionListSchema>;
