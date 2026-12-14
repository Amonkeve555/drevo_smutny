import { z } from "zod";
import { roleSchema } from "./workspace-access";

/** Fixed retention policy; the database applies the same intervals. Changing them is a reviewed migration. */
export const retentionPolicy = {
  invitationDays: 30,
  deletedDocumentDays: 365,
  downloadEventDays: 365,
} as const;
/** An owner should confirm who has access at least this often. */
export const reviewIntervalDays = 90;
export const inactiveMemberDays = 90;

const candidates = z.object({
  invitations: z.number().int().nonnegative(),
  documents: z.number().int().nonnegative(),
  downloadEvents: z.number().int().nonnegative(),
});
export type RetentionCandidates = z.infer<typeof candidates>;
export const accessReviewSchema = z.object({
  teamRevision: z.number().int().nonnegative(),
  members: z.array(
    z.object({
      userId: z.uuid(),
      email: z.string().nullable(),
      role: roleSchema,
      emailVerified: z.boolean(),
      lastActivityAt: z.string().nullable(),
      isMe: z.boolean(),
    }),
  ),
  invitations: z.array(
    z.object({
      id: z.uuid(),
      email: z.string(),
      role: roleSchema,
      expiresAt: z.string(),
      expired: z.boolean(),
    }),
  ),
  reviews: z.array(
    z.object({
      id: z.string(),
      reviewerEmail: z.string().nullable(),
      reviewedAt: z.string(),
      memberCount: z.number().int().positive(),
    }),
  ),
  retention: z.object({
    candidates,
    runs: z.array(
      z.object({
        id: z.string(),
        actorEmail: z.string().nullable(),
        ranAt: z.string(),
        invitations: z.number().int().nonnegative(),
        documents: z.number().int().nonnegative(),
        downloadEvents: z.number().int().nonnegative(),
      }),
    ),
  }),
});
export type AccessReview = z.infer<typeof accessReviewSchema>;
export const accessCommandSchema = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("confirm-review"),
      teamRevision: z.number().int().nonnegative().max(2147483646),
      confirmed: z.literal(true),
    })
    .strict(),
  z
    .object({
      kind: z.literal("apply-retention"),
      expected: candidates.strict(),
      confirmed: z.literal(true),
    })
    .strict(),
]);
export type AccessCommand = z.infer<typeof accessCommandSchema>;

const day = 24 * 60 * 60 * 1000;
export type AccessFinding = { level: "warning" | "info"; text: string };
/** Pure findings shown to the owner; they never change access by themselves. */
export function accessFindings(
  review: AccessReview,
  now: number,
): AccessFinding[] {
  const out: AccessFinding[] = [];
  const last = review.reviews[0];
  if (!last)
    out.push({ level: "warning", text: "Přístupy zatím nikdo nepotvrdil." });
  else if (now - Date.parse(last.reviewedAt) > reviewIntervalDays * day)
    out.push({
      level: "warning",
      text: `Poslední kontrola je starší než ${reviewIntervalDays} dní.`,
    });
  const owners = review.members.filter((m) => m.role === "owner").length;
  if (owners === 1 && review.members.length > 1)
    out.push({
      level: "info",
      text: "Firma má jen jednoho vlastníka. Zvažte druhého pro případ nedostupnosti.",
    });
  for (const m of review.members) {
    const who = m.email ?? "Neznámý účet";
    if (!m.emailVerified)
      out.push({ level: "warning", text: `${who}: e-mail není ověřený.` });
    if (
      !m.isMe &&
      (!m.lastActivityAt ||
        now - Date.parse(m.lastActivityAt) > inactiveMemberDays * day)
    )
      out.push({
        level: "info",
        text: `${who}: ve firmě nic nezměnil(a) déle než ${inactiveMemberDays} dní nebo vůbec. Potřebuje přístup?`,
      });
  }
  const expired = review.invitations.filter((i) => i.expired).length;
  if (expired)
    out.push({
      level: "info",
      text: `${expired} pozvánek vypršelo a čekají na úklid.`,
    });
  return out;
}
