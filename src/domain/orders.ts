import { z } from "zod";
import { demoSchema, type DemoState } from "@/demo/schema";
import {
  changeRoute,
  normalizeCaseState,
  orderIsPlanned,
} from "@/demo/case-adapter";
export const ordersHref = (id?: string) =>
  `/orders${id ? `/${encodeURIComponent(id)}` : ""}`;
export const orderStatuses = [
  "Přijato",
  "Čeká na sklad",
  "Připraveno",
  "V rozvozu",
  "Dokončeno",
] as const;
export function orderSignature(state: DemoState, id: string) {
  const normalized = normalizeCaseState(state);
  const order = normalized.orders.find((order) => order.id === id);
  if (!order) throw new Error("Zakázka už není dostupná.");
  return JSON.stringify([
    order.id,
    order.name,
    order.customer,
    order.place,
    order.status,
    order.quoteId ?? null,
    orderIsPlanned(normalized, id),
  ]);
}
const id = z.string().regex(/^[a-zA-Z0-9_-]{1,120}$/);
const fields = z
  .object({
    name: z.string().trim().min(1).max(200),
    customer: z.string().trim().max(200),
    place: z.string().trim().max(500),
  })
  .strict();
const target = { orderId: id, expected: z.string().max(8000) };
export const orderCommandSchema = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("order-create"),
      requestId: z.string().uuid(),
      fields,
    })
    .strict(),
  z.object({ kind: z.literal("order-edit"), ...target, fields }).strict(),
  z.object({ kind: z.literal("order-wait"), ...target }).strict(),
  z
    .object({
      kind: z.literal("order-ready"),
      ...target,
      acknowledged: z.literal(true),
    })
    .strict(),
]);
export type OrderCommand = z.infer<typeof orderCommandSchema>;
export function applyOrderCommand(
  source: DemoState,
  input: OrderCommand,
  now = new Date().toISOString(),
): DemoState {
  const command = orderCommandSchema.parse(input),
    state = normalizeCaseState(source);
  const date = new Date(now).toLocaleString("cs-CZ", {
    timeZone: "Europe/Prague",
  });
  if (command.kind === "order-create") {
    const orderId = `manual-order-${command.requestId}`;
    const existing = state.orders.find((order) => order.id === orderId);
    if (existing) {
      if (existing.creationPayload !== JSON.stringify(command.fields))
        throw new Error("Požadavek na vytvoření už byl použit s jinými údaji.");
      return state;
    }
    // Demo companies continue after the fictional Z-1041..; a company with no orders starts at Z-1.
    const floor = state.orders.length ? 1041 : 0;
    const max = state.orders.reduce(
      (max, order) => Math.max(max, Number(order.number?.slice(2)) || floor),
      floor,
    );
    state.orders.push({
      id: orderId,
      number: `Z-${max + 1}`,
      ...command.fields,
      status: "Přijato",
      creationPayload: JSON.stringify(command.fields),
      deliveryEvents: [{ date, text: "Samostatná zakázka vytvořena (demo)" }],
    });
    return demoSchema.parse(state);
  }
  const order = state.orders.find((order) => order.id === command.orderId);
  if (!order) throw new Error("Zakázka už není dostupná.");
  if (order.quoteId)
    throw new Error("Zakázku s nabídkou spravujte v jejím detailu kalkulace.");
  if (orderSignature(state, command.orderId) !== command.expected)
    throw new Error("Zakázka se změnila. Zkontrolujte aktuální údaje a stav.");
  if (order.status === "V rozvozu" || order.status === "Dokončeno")
    throw new Error("Probíhající nebo dokončenou zakázku nelze takto měnit.");
  if (command.kind === "order-edit") {
    if (
      JSON.stringify([order.name, order.customer, order.place]) ===
      JSON.stringify([
        command.fields.name,
        command.fields.customer,
        command.fields.place,
      ])
    )
      return state;
    if (orderIsPlanned(state, order.id!))
      throw new Error("Před úpravou údajů odeberte zakázku z plánu rozvozu.");
    Object.assign(order, command.fields);
  } else if (command.kind === "order-ready") {
    if (order.status === "Připraveno") return state;
    order.status = "Připraveno";
  } else {
    if (order.status === "Čeká na sklad") return state;
    order.status = "Čeká na sklad";
    changeRoute(state, order.id!, false);
  }
  order.deliveryEvents = [
    ...(order.deliveryEvents ?? []),
    {
      date,
      text:
        command.kind === "order-edit"
          ? "Údaje zakázky upraveny (demo)"
          : command.kind === "order-ready"
            ? "Materiál ručně ověřen (demo)"
            : "Zakázka čeká na materiál (demo)",
    },
  ];
  return demoSchema.parse(state);
}
