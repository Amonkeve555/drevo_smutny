import Decimal from "decimal.js";
import { z } from "zod";
import { demoSchema, type DemoState } from "@/demo/schema";
import {
  caseHref,
  getProducts,
  lineProduct,
  productById,
} from "@/demo/case-adapter";
import { caseShortages } from "./cases";
import { adjustStock, reservations, stockAdjustSchema } from "./stock";
const Exact = Decimal.clone({ precision: 40 });
export const inventoryHref = (productId?: string) =>
  `/inventory${productId ? `?product=${encodeURIComponent(productId)}` : ""}`;
export const quantity = (value: string | number) =>
  new Exact(value).toString().replace(".", ",");
export interface MaterialCase {
  quoteId: string;
  customer: string;
  subject: string;
  state: string;
  requested: string;
  shortage: string;
  verified: boolean;
  href: string;
}
/** Per-case estimates, never a shared reservation or procurement allocation. */
export function inventoryItems(state: DemoState) {
  const links = new Map<string, MaterialCase[]>();
  for (const quote of state.quotes) {
    const order = state.orders.find((order) => order.quoteId === quote.id);
    if (order?.status === "Dokončeno") continue;
    const verified =
      !!order && ["Připraveno", "V rozvozu"].includes(order.status);
    const shortages = caseShortages(state, quote);
    const byProduct = new Map<
      string,
      { requested: Decimal; shortage: Decimal }
    >();
    quote.lines.forEach((line, index) => {
      const product = lineProduct(line, state);
      if ("service" in product && product.service) return;
      const sum = byProduct.get(product.id) ?? {
        requested: new Exact(0),
        shortage: new Exact(0),
      };
      sum.requested = sum.requested.plus(line.qty);
      sum.shortage = sum.shortage.plus(shortages[index]);
      byProduct.set(product.id, sum);
    });
    for (const [productId, sum] of byProduct) {
      if (sum.requested.isZero()) continue;
      const existing = links.get(productId) ?? [];
      existing.push({
        quoteId: quote.id,
        customer: quote.customer,
        subject: quote.subject,
        state: order?.status ?? quote.state,
        requested: sum.requested.toString(),
        shortage: sum.shortage.toString(),
        verified,
        href: caseHref(quote.id, "purchasing"),
      });
      links.set(productId, existing);
    }
  }
  const reserved = reservations(state);
  return getProducts(state)
    .filter((product) => !("service" in product && product.service))
    .map((product) => {
      // Fixed fixture catalog → legacy stock positions is the compatibility boundary.
      const stock = product.stock === null ? null : state.stock[product.stock];
      const cases = links.get(product.id) ?? [];
      return {
        id: product.id,
        name: stock?.name ?? product.name,
        unit: product.unit,
        supplier: product.supplier,
        qty: stock?.qty ?? null,
        min: stock?.min ?? null,
        reserved: stock
          ? (reserved.get(product.id) ?? new Exact(0)).toString()
          : null,
        available: stock
          ? new Exact(stock.qty).minus(reserved.get(product.id) ?? 0).toString()
          : null,
        movements: (state.stockMovements ?? [])
          .filter((m) => m.productId === product.id)
          .reverse(),
        low: !!stock && stock.qty < stock.min,
        topUp: stock
          ? Exact.max(new Exact(stock.min).minus(stock.qty), 0).toString()
          : "0",
        cases,
        missingCases: cases.filter(
          (item) => !item.verified && new Exact(item.shortage).gt(0),
        ),
        replenishment: state.purchases.find(
          (purchase) => purchase.id === `stock-minimum-${product.id}`,
        ),
      };
    });
}
export const inventoryCommandSchema = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("replenish"),
      productId: z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/),
    })
    .strict(),
  stockAdjustSchema,
]);
export type InventoryCommand = z.infer<typeof inventoryCommandSchema>;
/** Creates an unapproved fictional proposal only; inventory is unchanged. */
export function applyInventoryCommand(
  source: DemoState,
  input: InventoryCommand,
): DemoState {
  const command = inventoryCommandSchema.parse(input);
  if (command.kind === "stock-adjust") return adjustStock(source, command);
  const product = productById(command.productId, source);
  if (product.stock === null || ("service" in product && product.service))
    throw new Error("Tato položka nemá evidovanou skladovou zásobu.");
  const state = structuredClone(source);
  const id = `stock-minimum-${product.id}`;
  if (state.purchases.some((purchase) => purchase.id === id)) return state;
  const stock = state.stock[product.stock];
  const amount = new Exact(stock.min).minus(stock.qty);
  if (amount.lte(0)) throw new Error("Zásoba není pod minimem.");
  state.purchases.push({
    id,
    productId: product.id,
    source: "stock-minimum",
    name: stock.name,
    qty: `${amount.toString()} ${product.unit}`,
    quantity: amount.toNumber(),
    unit: product.unit,
    supplier: product.supplier,
    approved: false,
  });
  return demoSchema.parse(state);
}
