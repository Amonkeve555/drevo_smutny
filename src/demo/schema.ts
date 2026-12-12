import { z } from "zod";
import fixtures from "./fixtures.json";
const nonnegative = z.number().finite().nonnegative();
const integer = z.number().int().nonnegative();
const orderStatus = z.enum([
  "Přijato",
  "Čeká na sklad",
  "Připraveno",
  "V rozvozu",
  "Dokončeno",
]);
// Passthrough retains fields owned by the temporary prototype bridge.
const mail = z
  .object({
    id: z
      .string()
      .regex(/^[a-zA-Z0-9_-]{1,100}$/)
      .optional(),
    from: z.string(),
    provider: z.enum(["Gmail", "Outlook", "Seznam"]),
    subject: z.string(),
    body: z.string(),
    draft: z.string(),
    sent: z.boolean().optional(),
    order: z.boolean().optional(),
  })
  .passthrough();
const order = z
  .object({
    name: z.string(),
    customer: z.string(),
    place: z.string(),
    status: orderStatus,
    quoteId: z.string().optional(),
  })
  .passthrough();
const line = z
  .object({
    pid: integer.max(fixtures.catalog.length - 1),
    qty: nonnegative,
    cost: nonnegative,
    price: nonnegative,
  })
  .passthrough();
const quote = z
  .object({
    id: z.string(),
    mail: integer,
    customer: z.string(),
    subject: z.string(),
    place: z.string(),
    state: z.enum(["Koncept", "Nabídka odeslána", "Zakázka potvrzena"]),
    lines: z.array(line),
  })
  .passthrough();
export const demoSchema = z
  .object({
    mails: z.array(mail),
    orders: z.array(order),
    stock: z
      .array(
        z
          .object({
            name: z.string(),
            qty: nonnegative,
            min: nonnegative,
            unit: z.string(),
          })
          .passthrough(),
      )
      .length(4),
    purchases: z.array(
      z
        .object({
          name: z.string(),
          qty: z.string(),
          supplier: z.string(),
          approved: z.boolean(),
          quoteId: z.string().optional(),
          received: z.boolean().optional(),
        })
        .passthrough(),
    ),
    km: nonnegative,
    route: z.array(integer),
    chat: z.array(
      z
        .object({ q: z.string(), a: z.string(), tab: integer.max(11) })
        .passthrough(),
    ),
    quotes: z.array(quote),
  })
  .passthrough()
  .superRefine((state, ctx) => {
    if (
      state.route.some((index) => index >= state.orders.length) ||
      state.quotes.some((q) => q.mail >= state.mails.length)
    ) {
      ctx.addIssue({ code: "custom", message: "Invalid demo relationship" });
    }
    if (new Set(state.quotes.map((q) => q.id)).size !== state.quotes.length) {
      ctx.addIssue({ code: "custom", message: "Duplicate quotation ID" });
    }
  })
  .transform((state) => ({
    ...state,
    mails: state.mails.map((message, index) => ({
      ...message,
      id: message.id ?? `demo-mail-${index + 1}`,
    })),
  }))
  .superRefine((state, ctx) => {
    if (
      new Set(state.mails.map((message) => message.id)).size !==
      state.mails.length
    )
      ctx.addIssue({ code: "custom", message: "Duplicate mail ID" });
  });
export type DemoState = z.infer<typeof demoSchema>;
export type DemoQuote = DemoState["quotes"][number];
export function createDemoState(): DemoState {
  return demoSchema.parse(structuredClone(fixtures.initial));
}
export function readDemoSnapshot(raw: string | null): {
  state: DemoState;
  error: string | null;
} {
  if (!raw) return { state: createDemoState(), error: null };
  try {
    return { state: demoSchema.parse(JSON.parse(raw)), error: null };
  } catch {
    return {
      state: createDemoState(),
      error:
        "Uložená ukázková data nelze načíst. Zobrazujeme výchozí ukázku; původní záznam zůstal zachován.",
    };
  }
}
