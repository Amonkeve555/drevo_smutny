import Decimal from "decimal.js";
import { z } from "zod";
import { demoSchema, type DemoState } from "@/demo/schema";
import { getProducts, normalizeCaseState } from "@/demo/case-adapter";
import { supplierDirectory } from "@/domain/suppliers";
import {
  businessRecordsSchema,
  toBusinessRecords,
  fromBusinessRecords,
} from "./records";
const id = z.string().regex(/^[A-Za-z0-9_-]{1,120}$/),
  pos = z.number().int().nonnegative();
const decimal = z
  .string()
  .max(100)
  .refine((v) => {
    try {
      const n = new Decimal(v);
      return n.isFinite() && n.gte(0) && n.lte("1000000000000");
    } catch {
      return false;
    }
  });
export const supplyRecordsSchema = businessRecordsSchema.extend({
  suppliers: z.array(
    z.object({
      id,
      position: pos,
      name: z.string(),
      description: z.string(),
      focus: z.string(),
    }),
  ),
  // Absent in payloads read before the contacts migration.
  supplier_contacts: z
    .array(
      z.object({
        supplier_id: id,
        id,
        position: pos,
        name: z.string(),
        role: z.string(),
        phone: z.string(),
        email: z.string(),
      }),
    )
    .default([]),
  products: z.array(
    z.object({
      id,
      position: pos,
      name: z.string(),
      unit: z.string(),
      price: decimal,
      cost: decimal,
      supplier_id: id.nullable(),
      service: z.boolean(),
      stock_slot: pos.nullable(),
      stock_name: z.string().nullable(),
      stock_quantity: decimal.nullable(),
      stock_minimum: decimal.nullable(),
    }),
  ),
  purchases: z.array(
    z.object({
      id,
      position: pos,
      supplier_id: id.nullable(),
      supplier_name: z.string(),
      source: z.string().nullable(),
      source_quote_id: z.string().nullable(),
      quote_id: id.nullable(),
      quote_version: z.number().int().positive().nullable(),
      order_id: id.nullable(),
      approved: z.boolean(),
      received: z.boolean(),
      extras: z.record(z.string(), z.unknown()),
    }),
  ),
  // Recent ledger entries; absent in payloads read before the stock migration.
  stock_movements: z
    .array(
      z.object({
        id: z.string().regex(/^[A-Za-z0-9_-]{1,160}$/),
        product_id: id,
        kind: z.enum(["receipt", "issue", "adjustment"]),
        quantity: z.string().max(40),
        balance: z.string().max(40),
        purchase_id: z.string().nullable(),
        order_id: z.string().nullable(),
        note: z.string().nullable(),
        recorded_at: z.string().nullable(),
      }),
    )
    .default([]),
  purchase_items: z.array(
    z.object({
      purchase_id: id,
      id,
      position: pos,
      name: z.string(),
      quantity_text: z.string(),
      quantity: decimal.nullable(),
      unit: z.string().nullable(),
      source_product_id: z.string().nullable(),
      product_id: id.nullable(),
      source_line_id: z.string().nullable(),
      quote_id: id.nullable(),
      quote_version: z.number().int().positive().nullable(),
      line_id: id.nullable(),
    }),
  ),
});
const canonicalDecimal = (v: string) =>
  new Decimal(v).toDecimalPlaces(4).toFixed();
export type SupplyRecords = z.infer<typeof supplyRecordsSchema>;
const omit = (o: Record<string, unknown>, keys: string[]) =>
  Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));
export function toSupplyRecords(source: DemoState): SupplyRecords {
  const state = normalizeCaseState(demoSchema.parse(source)),
    core = toBusinessRecords(state);
  const directory = state.suppliers ?? supplierDirectory;
  const suppliers = directory.map((s, position) => ({
    id: s.id,
    name: s.name,
    description: s.description,
    focus: s.focus,
    position,
  }));
  const supplier_contacts = directory.flatMap((s) =>
    ("contacts" in s ? (s.contacts ?? []) : []).map((c, position) => ({
      supplier_id: s.id,
      id: c.id,
      position,
      name: c.name,
      role: c.role ?? "",
      phone: c.phone ?? "",
      email: c.email ?? "",
    })),
  );
  const products = getProducts(state).map((p, position) => {
    const stock = p.stock === null ? null : state.stock[p.stock];
    if (stock && stock.unit !== p.unit)
      throw new Error("Stock unit does not match product");
    return {
      id: p.id,
      position,
      name: p.name,
      unit: p.unit,
      price: new Decimal(p.price).toFixed(),
      cost: new Decimal(p.cost).toFixed(),
      supplier_id:
        ("supplierId" in p ? p.supplierId : undefined) ??
        suppliers.find((s) => s.name === p.supplier)?.id ??
        null,
      service: !!("service" in p && p.service),
      stock_slot: p.stock,
      stock_name: stock?.name ?? null,
      stock_quantity: stock ? new Decimal(stock.qty).toFixed() : null,
      stock_minimum: stock ? new Decimal(stock.min).toFixed() : null,
    };
  });
  const items: SupplyRecords["purchase_items"] = [];
  const purchases = state.purchases.map((p, position) => {
    const quote = state.quotes.find((q) => q.id === p.quoteId),
      order = state.orders.find((o) => o.quoteId === p.quoteId && !!p.quoteId);
    const version =
      order && quote?.state === "Zakázka potvrzena" ? quote.version! : null;
    const line =
      version !== null
        ? quote?.approvedRevisions
            ?.find((r) => r.version === version)
            ?.lines.find((l) => l.id === p.lineId)
        : null;
    const product = products.find(
      (product) =>
        product.id === p.productId &&
        !product.service &&
        product.unit === p.unit,
    );
    items.push({
      id: p.id!,
      purchase_id: p.id!,
      position: 0,
      name: p.name,
      quantity_text: p.qty,
      quantity:
        p.quantity === undefined ? null : new Decimal(p.quantity).toFixed(),
      unit: p.unit ?? null,
      source_product_id: p.productId ?? null,
      product_id: product?.id ?? null,
      source_line_id: p.lineId ?? null,
      quote_id: line ? quote!.id : null,
      quote_version: line ? version : null,
      line_id: line?.id ?? null,
    });
    return {
      id: p.id!,
      position,
      supplier_id:
        p.supplierId ??
        suppliers.find((s) => s.name === p.supplier)?.id ??
        null,
      supplier_name: p.supplier,
      source: typeof p.source === "string" ? p.source : null,
      source_quote_id: p.quoteId ?? null,
      quote_id: quote?.id ?? null,
      quote_version: version,
      order_id: version !== null ? order!.id! : null,
      approved: p.approved,
      received: p.received ?? false,
      extras: omit(p, [
        "id",
        "name",
        "qty",
        "quantity",
        "unit",
        "supplier",
        "supplierId",
        "productId",
        "lineId",
        "quoteId",
        "source",
        "approved",
        "received",
      ]),
    };
  });
  return supplyRecordsSchema.parse({
    ...core,
    remainder: omit(core.remainder, [
      "stockMovements",
      "stock",
      "purchases",
      "products",
      "suppliers",
    ]),
    suppliers,
    supplier_contacts,
    products,
    purchases,
    purchase_items: items,
    stock_movements: (state.stockMovements ?? []).map((m) => ({
      id: m.id,
      product_id: m.productId,
      kind: m.kind,
      quantity: m.quantity,
      balance: m.balance,
      purchase_id: m.purchaseId ?? null,
      order_id: m.orderId ?? null,
      note: m.note ?? null,
      recorded_at: m.at,
    })),
  });
}
export function fromSupplyRecords(input: unknown): DemoState {
  const r = supplyRecordsSchema.parse(input),
    ordered = <T extends { position: number }>(v: T[]) =>
      [...v].sort((a, b) => a.position - b.position);
  const suppliers = ordered(r.suppliers).map((s) => {
    const contacts = ordered(
      r.supplier_contacts.filter((c) => c.supplier_id === s.id),
    ).map((c) => ({
      id: c.id,
      name: c.name,
      ...(c.role ? { role: c.role } : {}),
      ...(c.phone ? { phone: c.phone } : {}),
      ...(c.email ? { email: c.email } : {}),
    }));
    return {
      ...omit(s, ["position"]),
      ...(contacts.length ? { contacts } : {}),
    };
  });
  const products = ordered(r.products).map((p) => ({
    id: p.id,
    name: p.name,
    unit: p.unit,
    price: Number(p.price),
    cost: Number(p.cost),
    stock: p.stock_slot,
    ...(p.service ? { service: true } : {}),
    supplier: r.suppliers.find((s) => s.id === p.supplier_id)?.name ?? "",
    ...(p.supplier_id ? { supplierId: p.supplier_id } : {}),
  }));
  const stock = ordered(
    r.products
      .filter((p) => p.stock_slot !== null)
      .map((p) => ({ ...p, position: p.stock_slot! })),
  ).map((p) => ({
    name: p.stock_name!,
    qty: Number(p.stock_quantity),
    min: Number(p.stock_minimum),
    unit: p.unit,
  }));
  const purchases = ordered(r.purchases).map((p) => {
    const items = r.purchase_items.filter((i) => i.purchase_id === p.id);
    if (items.length !== 1) throw new Error("Unsupported purchase item count");
    const i = items[0];
    return {
      ...p.extras,
      id: p.id,
      name: i.name,
      qty: i.quantity_text,
      supplier: p.supplier_name,
      ...(p.supplier_id ? { supplierId: p.supplier_id } : {}),
      approved: p.approved,
      received: p.received,
      ...(i.quantity !== null ? { quantity: Number(i.quantity) } : {}),
      ...(i.unit !== null ? { unit: i.unit } : {}),
      ...(i.source_product_id ? { productId: i.source_product_id } : {}),
      ...(i.source_line_id ? { lineId: i.source_line_id } : {}),
      ...(p.source_quote_id ? { quoteId: p.source_quote_id } : {}),
      ...(p.source ? { source: p.source } : {}),
    };
  });
  const stockMovements = [...r.stock_movements]
    .sort(
      (a, b) =>
        (a.recorded_at ?? "").localeCompare(b.recorded_at ?? "") ||
        a.id.localeCompare(b.id),
    )
    .map((m) => ({
      id: m.id,
      productId: m.product_id,
      kind: m.kind,
      quantity: canonicalDecimal(m.quantity),
      balance: canonicalDecimal(m.balance),
      at: m.recorded_at ?? "",
      ...(m.purchase_id ? { purchaseId: m.purchase_id } : {}),
      ...(m.order_id ? { orderId: m.order_id } : {}),
      ...(m.note ? { note: m.note } : {}),
    }));
  return fromBusinessRecords({
    remainder: {
      ...r.remainder,
      stock,
      purchases,
      products,
      suppliers,
      ...(stockMovements.length ? { stockMovements } : {}),
    },
    quotes: r.quotes,
    lines: r.lines,
    revisions: r.revisions,
    revision_lines: r.revision_lines,
    orders: r.orders,
  });
}
