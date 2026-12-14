import { z } from "zod";
import type { DemoState } from "@/demo/schema";
import {
  mailRecordsSchema,
  toMailRecords,
  fromMailRecords,
} from "./mail-records";
export const assistantRecordsSchema = mailRecordsSchema.extend({
  remainder: mailRecordsSchema.shape.remainder.refine((r) => !("chat" in r)),
  conversation: z.object({ id: z.literal("default") }).strict(),
  turns: z.array(
    z
      .object({
        conversation_id: z.literal("default"),
        id: z.string().regex(/^[A-Za-z0-9_-]{1,120}$/),
        position: z.number().int().nonnegative(),
        question: z.string(),
        answer: z.string(),
        target_tab: z.number().int().min(0).max(11),
        source: z.string().nullable(),
        extras: z.record(z.string(), z.unknown()),
      })
      .strict(),
  ),
});
export type AssistantRecords = z.infer<typeof assistantRecordsSchema>;
export function toAssistantRecords(source: DemoState): AssistantRecords {
  const mail = toMailRecords(source),
    state = fromMailRecords(mail);
  return assistantRecordsSchema.parse({
    ...mail,
    remainder: Object.fromEntries(
      Object.entries(mail.remainder).filter(([key]) => key !== "chat"),
    ),
    conversation: { id: "default" },
    turns: state.chat.map((turn, position) => ({
      conversation_id: "default",
      id: turn.id!,
      position,
      question: turn.q,
      answer: turn.a,
      target_tab: turn.tab,
      source: typeof turn.source === "string" ? turn.source : null,
      extras: Object.fromEntries(
        Object.entries(turn).filter(
          ([key]) =>
            !["id", "q", "a", "tab"].includes(key) &&
            !(key === "source" && typeof turn.source === "string"),
        ),
      ),
    })),
  });
}
export function fromAssistantRecords(input: unknown): DemoState {
  const {
    conversation: _conversation,
    turns,
    ...mail
  } = assistantRecordsSchema.parse(input);
  void _conversation;
  const ordered = [...turns].sort((a, b) => a.position - b.position);
  if (
    new Set(ordered.map((t) => t.id)).size !== ordered.length ||
    ordered.some((t, i) => t.position !== i)
  )
    throw new Error("Invalid assistant turn sequence");
  return fromMailRecords({
    ...mail,
    remainder: {
      ...mail.remainder,
      chat: ordered.map((turn) => ({
        ...turn.extras,
        id: turn.id,
        q: turn.question,
        a: turn.answer,
        tab: turn.target_tab,
        ...(turn.source !== null ? { source: turn.source } : {}),
      })),
    },
  });
}
