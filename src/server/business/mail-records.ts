import { z } from "zod";
import {
  mailboxSchema,
  mailProviderSchema,
  type DemoState,
} from "@/demo/schema";
import {
  toDeliveryRecords,
  fromDeliveryRecords,
  deliveryRecordsSchema,
} from "./delivery-records";

const mailId = z.string().regex(/^[A-Za-z0-9_-]{1,100}$/);
export const mailRecordsSchema = deliveryRecordsSchema.extend({
  remainder: deliveryRecordsSchema.shape.remainder.refine(
    (r) => !("mails" in r) && !("mailboxes" in r),
  ),
  mailboxes: z.array(
    mailboxSchema.extend({ position: z.number().int().nonnegative() }),
  ),
  messages: z.array(
    z
      .object({
        id: mailId,
        position: z.number().int().nonnegative(),
        sender: z.string(),
        provider: mailProviderSchema,
        mailbox_id: mailId.nullable(),
        recipient_address: z.email().max(320).nullable(),
        subject: z.string(),
        body: z.string(),
        legacy_order_flag: z.boolean().nullable(),
        extras: z.record(z.string(), z.unknown()),
      })
      .strict(),
  ),
  reply_drafts: z.array(
    z
      .object({
        mail_id: mailId,
        body: z.string(),
        simulated_approved: z.boolean(),
        approved_body: z.string().nullable(),
      })
      .strict()
      .refine((d) =>
        d.simulated_approved
          ? !!d.body.trim() && d.approved_body === d.body
          : d.approved_body === null,
      ),
  ),
});
export type MailRecords = z.infer<typeof mailRecordsSchema>;

export function toMailRecords(source: DemoState): MailRecords {
  const delivery = toDeliveryRecords(source);
  const state = fromDeliveryRecords(delivery);
  const remainder = Object.fromEntries(
    Object.entries(delivery.remainder).filter(
      ([key]) => !["mails", "mailboxes"].includes(key),
    ),
  );
  return mailRecordsSchema.parse({
    ...delivery,
    remainder,
    mailboxes: (state.mailboxes ?? []).map((box, position) => ({
      ...box,
      position,
    })),
    messages: state.mails.map((m, position) => ({
      id: m.id,
      position,
      sender: m.from,
      provider: m.provider,
      mailbox_id: m.mailboxId ?? null,
      recipient_address: m.recipientAddress ?? null,
      subject: m.subject,
      body: m.body,
      legacy_order_flag: m.order ?? null,
      extras: Object.fromEntries(
        Object.entries(m).filter(
          ([key]) =>
            ![
              "id",
              "from",
              "provider",
              "subject",
              "body",
              "draft",
              "sent",
              "order",
              "mailboxId",
              "recipientAddress",
            ].includes(key),
        ),
      ),
    })),
    reply_drafts: state.mails.map((m) => ({
      mail_id: m.id,
      body: m.draft,
      simulated_approved: m.sent ?? false,
      approved_body: m.sent ? m.draft : null,
    })),
  });
}

export function fromMailRecords(input: unknown): DemoState {
  const { messages, reply_drafts, mailboxes, ...delivery } =
    mailRecordsSchema.parse(input);
  if (
    new Set(messages.map((m) => m.id)).size !== messages.length ||
    new Set(reply_drafts.map((d) => d.mail_id)).size !== reply_drafts.length ||
    reply_drafts.length !== messages.length
  )
    throw new Error("Each message requires one distinct reply draft");
  const mails = [...messages]
    .sort((a, b) => a.position - b.position)
    .map((m) => {
      const draft = reply_drafts.find((d) => d.mail_id === m.id);
      if (!draft) throw new Error("Missing reply draft");
      return {
        ...m.extras,
        id: m.id,
        from: m.sender,
        provider: m.provider,
        ...(m.mailbox_id ? { mailboxId: m.mailbox_id } : {}),
        ...(m.recipient_address
          ? { recipientAddress: m.recipient_address }
          : {}),
        subject: m.subject,
        body: m.body,
        draft: draft.body,
        sent: draft.simulated_approved,
        ...(m.legacy_order_flag === null ? {} : { order: m.legacy_order_flag }),
      };
    });
  return fromDeliveryRecords({
    ...delivery,
    remainder: {
      ...delivery.remainder,
      mails,
      mailboxes: [...mailboxes]
        .sort((a, b) => a.position - b.position)
        .map(({ position: _position, ...box }) => {
          void _position;
          return box;
        }),
    },
  });
}
