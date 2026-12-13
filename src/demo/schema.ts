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
// Passthrough preserves older fictional snapshots until the normalized data migration.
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
    id: z
      .string()
      .regex(/^[a-zA-Z0-9_-]{1,120}$/)
      .optional(),
    name: z.string(),
    customer: z.string(),
    place: z.string(),
    status: orderStatus,
    quoteId: z.string().optional(),
    number: z
      .string()
      .regex(/^Z-[0-9]+$/)
      .optional(),
    creationPayload: z.string().max(8000).optional(),
    deliveryEvents: z
      .array(z.object({ text: z.string(), date: z.string() }))
      .optional(),
  })
  .passthrough();
const line = z
  .object({
    id: z
      .string()
      .regex(/^[a-zA-Z0-9_-]{1,120}$/)
      .optional(),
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
    mailId: z.string().optional(),
    notes: z.string().max(10000).optional(),
    events: z
      .array(z.object({ text: z.string(), date: z.string() }).passthrough())
      .optional(),
    docs: z.array(z.string()).optional(),
    purchaseCreated: z.boolean().optional(),
    version: z.number().int().positive().optional(),
    lineSequence: z.number().int().positive().optional(),
    approvedRevisions: z
      .array(
        z.object({
          version: z.number().int().positive(),
          place: z.string(),
          lines: z.array(line),
          currency: z.literal("CZK"),
          taxRate: z.literal("0.21"),
          rounding: z.literal("line-half-up-2"),
          approvedAt: z.string(),
          simulation: z.literal(true),
        }),
      )
      .optional(),
  })
  .passthrough();
export const supplyProductSchema = z.object({
  id: z.string(),
  name: z.string(),
  unit: z.string(),
  price: nonnegative,
  cost: nonnegative,
  stock: integer.max(3).nullable(),
  service: z.boolean().optional(),
  supplier: z.string(),
  supplierId: z.string().optional(),
});
export const supplySupplierSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  focus: z.string(),
});
export const demoSchema = z
  .object({
    products: z.array(supplyProductSchema).length(6).optional(),
    suppliers: z.array(supplySupplierSchema).optional(),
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
          supplierId: z.string().optional(),
          approved: z.boolean(),
          id: z
            .string()
            .regex(/^[a-zA-Z0-9_-]{1,120}$/)
            .optional(),
          quantity: nonnegative.optional(),
          unit: z.string().optional(),
          productId: z.string().optional(),
          lineId: z.string().optional(),
          quoteId: z.string().optional(),
          received: z.boolean().optional(),
        })
        .passthrough(),
    ),
    km: nonnegative,
    route: z.array(integer),
    routeOrderIds: z
      .array(z.string().regex(/^[a-zA-Z0-9_-]{1,120}$/))
      .optional(),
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
    if (
      state.routeOrderIds &&
      (new Set(state.routeOrderIds).size !== state.routeOrderIds.length ||
        state.routeOrderIds.some(
          (id) => !state.orders.some((order) => order.id === id),
        ))
    )
      ctx.addIssue({
        code: "custom",
        message: "Invalid stable route relationship",
      });
    const orderQuotes = state.orders
      .map((order) => order.quoteId)
      .filter(Boolean);
    if (new Set(orderQuotes).size !== orderQuotes.length)
      ctx.addIssue({ code: "custom", message: "Duplicate order relationship" });
    for (const quote of state.quotes) {
      const ids = quote.lines.map((line) => line.id).filter(Boolean);
      if (new Set(ids).size !== ids.length)
        ctx.addIssue({ code: "custom", message: "Duplicate line ID" });
    }
    for (const items of [state.orders, state.purchases]) {
      const ids = items.map((item) => item.id).filter(Boolean);
      if (new Set(ids).size !== ids.length)
        ctx.addIssue({ code: "custom", message: "Duplicate record ID" });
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
    for (const quote of state.quotes) {
      if (quote.mailId && !state.mails.some((mail) => mail.id === quote.mailId))
        ctx.addIssue({
          code: "custom",
          message: "Invalid stable mail relationship",
        });
    }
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
