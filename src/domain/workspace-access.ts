import { z } from "zod";
export const roleSchema = z.enum(["owner", "operator", "viewer"]);
export const workspaceScopeSchema = z
  .object({
    tenantId: z.uuid(),
    selectionVersion: z.number().int().positive().max(2147483646),
  })
  .strict();
export type WorkspaceScope = z.infer<typeof workspaceScopeSchema>;
export const roleLabels = {
  owner: "Vlastník",
  operator: "Pracovník",
  viewer: "Pouze čtení",
};
export const teamContextSchema = z.object({
  scope: workspaceScopeSchema,
  role: roleSchema.nullable(),
  name: z.string().nullable(),
  teamRevision: z.number().int().nonnegative().nullable(),
  workspaces: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      role: roleSchema,
      kind: z.enum(["demo", "empty"]).default("demo"),
    }),
  ),
  members: z.array(
    z.object({
      userId: z.uuid(),
      email: z.string().nullable(),
      role: roleSchema,
    }),
  ),
  invitations: z.array(
    z.object({
      id: z.uuid(),
      email: z.string(),
      role: roleSchema,
      status: z.enum(["pending", "accepted", "revoked"]),
      expires_at: z.string(),
      created_at: z.string(),
    }),
  ),
  events: z.array(
    z.object({
      team_revision: z.number(),
      kind: z.string(),
      recorded_at: z.string(),
    }),
  ),
});
export type TeamContext = z.infer<typeof teamContextSchema>;
export const teamCommandSchema = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("rename"),
      name: z.string().trim().min(1).max(120),
    })
    .strict(),
  z
    .object({
      kind: z.literal("invite"),
      id: z.uuid(),
      email: z
        .email()
        .max(254)
        .transform((v) => v.trim().toLowerCase()),
      role: z.enum(["operator", "viewer"]),
      code: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
    })
    .strict(),
  z
    .object({
      kind: z.literal("revoke-invite"),
      id: z.uuid(),
      confirmed: z.literal(true),
    })
    .strict(),
  z
    .object({
      kind: z.literal("role"),
      userId: z.uuid(),
      expectedRole: roleSchema,
      role: roleSchema,
      confirmed: z.literal(true),
    })
    .strict(),
  z
    .object({
      kind: z.literal("remove"),
      userId: z.uuid(),
      expectedRole: roleSchema,
      confirmed: z.literal(true),
    })
    .strict(),
]);
