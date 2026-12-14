import Decimal from "decimal.js";
import { z } from "zod";
import { demoSchema, type DemoState } from "@/demo/schema";
import { getProducts } from "@/demo/case-adapter";
import { supplierDirectory } from "./suppliers";
import { materialUnits } from "./purchasing";

/** Units accepted for user-added stock items (also enforced by the database writer). */
export const catalogUnits = materialUnits;
const amount = z
  .string()
  .trim()
  .max(30)
  .regex(/^\d{1,12}([.,]\d{1,4})?$/, "Zadejte nezáporné číslo.");
const supplierId = z.string().regex(/^[a-zA-Z0-9_-]{1,120}$/);
/** Contact as typed in the form: blank optional fields are dropped, at least name is required. */
const contactInput = z
  .object({
    id: supplierId.optional(),
    name: z.string().trim().min(1, "Vyplňte jméno kontaktu.").max(200),
    role: z.string().trim().max(100),
    phone: z
      .string()
      .trim()
      .max(40)
      .regex(/^(\+?[0-9 ()/-]{3,40})?$/, "Telefon obsahuje nepovolené znaky."),
    email: z.union([z.literal(""), z.email("Neplatný e-mail.").max(320)]),
  })
  .strict();
export type ContactInput = z.infer<typeof contactInput>;
export type SupplierContact = NonNullable<
  NonNullable<DemoState["suppliers"]>[number]["contacts"]
>[number];
export const contactsSignature = (contacts: SupplierContact[] = []) =>
  JSON.stringify(
    contacts.map((c) => [
      c.id,
      c.name,
      c.role ?? "",
      c.phone ?? "",
      c.email ?? "",
    ]),
  );
function toContacts(
  inputs: ContactInput[],
  requestId: string,
): SupplierContact[] {
  return inputs.map((c, index) => ({
    id: c.id ?? `contact-${requestId}-${index + 1}`,
    name: c.name,
    ...(c.role ? { role: c.role } : {}),
    ...(c.phone ? { phone: c.phone } : {}),
    ...(c.email ? { email: c.email } : {}),
  }));
}
export const catalogCommandSchema = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("catalog-add-supplier"),
      requestId: z.string().uuid(),
      name: z.string().trim().min(1).max(200),
      focus: z.string().trim().max(200),
      description: z.string().trim().max(1000),
      contacts: z
        .array(contactInput.omit({ id: true }))
        .max(20)
        .default([]),
    })
    .strict(),
  z
    .object({
      kind: z.literal("catalog-set-supplier-contacts"),
      requestId: z.string().uuid(),
      supplierId,
      expected: z.string().max(100000),
      contacts: z.array(contactInput).max(20),
    })
    .strict(),
  z
    .object({
      kind: z.literal("catalog-add-product"),
      requestId: z.string().uuid(),
      name: z.string().trim().min(1).max(200),
      unit: z.enum(catalogUnits),
      supplierId: supplierId.nullable(),
      quantity: amount,
      minimum: amount,
      cost: amount,
      price: amount,
    })
    .strict(),
]);
export type CatalogCommand = z.input<typeof catalogCommandSchema>;
const decimal = (value: string) => new Decimal(value.replace(",", "."));
const key = (text: string) => text.trim().toLocaleLowerCase("cs");

/**
 * Appends a fictional supplier or stocked item. Existing entries are never edited.
 * Request-bound IDs make retries idempotent; a reused request ID with other content fails.
 */
export function applyCatalogCommand(
  source: DemoState,
  input: CatalogCommand,
): DemoState {
  const command = catalogCommandSchema.parse(input);
  const state = structuredClone(source);
  // Legacy local snapshots rely on the fixture fallback; materialize it before appending.
  state.suppliers ??= supplierDirectory.map((s) => ({ ...s }));
  state.products ??= getProducts(source).map((product) => {
    const { legacyIndex, ...rest } = product;
    void legacyIndex;
    return rest;
  });
  if (command.kind === "catalog-add-supplier") {
    const id = `supplier-${command.requestId}`;
    const existing = state.suppliers.find((s) => s.id === id);
    if (existing) {
      if (existing.name !== command.name)
        throw new Error("Požadavek už byl použit s jiným obsahem.");
      return source;
    }
    if (state.suppliers.some((s) => key(s.name) === key(command.name)))
      throw new Error("Dodavatel s tímto názvem už existuje.");
    const contacts = toContacts(command.contacts, command.requestId);
    state.suppliers.push({
      id,
      name: command.name,
      focus: command.focus,
      description: command.description,
      ...(contacts.length ? { contacts } : {}),
    });
    return demoSchema.parse(state);
  }
  if (command.kind === "catalog-set-supplier-contacts") {
    const supplier = state.suppliers.find((s) => s.id === command.supplierId);
    if (!supplier) throw new Error("Dodavatel už není dostupný.");
    const known = new Set((supplier.contacts ?? []).map((c) => c.id));
    if (command.contacts.some((c) => c.id && !known.has(c.id)))
      throw new Error("Kontakty se mezitím změnily. Obnovte stránku.");
    const next = toContacts(command.contacts, command.requestId);
    // An exact retry of an already saved edit is a no-op.
    if (contactsSignature(supplier.contacts) === contactsSignature(next))
      return source;
    if (contactsSignature(supplier.contacts) !== command.expected)
      throw new Error("Kontakty se mezitím změnily. Obnovte stránku.");
    if (next.length) supplier.contacts = next;
    else delete supplier.contacts;
    return demoSchema.parse(state);
  }
  const id = `product-${command.requestId}`;
  const existing = state.products.find((p) => p.id === id);
  if (existing) {
    if (existing.name !== command.name || existing.unit !== command.unit)
      throw new Error("Požadavek už byl použit s jiným obsahem.");
    return source;
  }
  if (
    getProducts(state).some(
      (p) => key(p.name) === key(command.name) && p.unit === command.unit,
    )
  )
    throw new Error("Položka s tímto názvem a jednotkou už existuje.");
  const supplier = command.supplierId
    ? state.suppliers.find((s) => s.id === command.supplierId)
    : null;
  if (command.supplierId && !supplier)
    throw new Error("Vybraný dodavatel už není dostupný.");
  const values = {
    quantity: decimal(command.quantity),
    minimum: decimal(command.minimum),
    cost: decimal(command.cost),
    price: decimal(command.price),
  };
  state.products.push({
    id,
    name: command.name,
    unit: command.unit,
    price: values.price.toNumber(),
    cost: values.cost.toNumber(),
    stock: state.stock.length,
    supplier: supplier?.name ?? "",
    ...(supplier ? { supplierId: supplier.id } : {}),
  });
  state.stock.push({
    name: command.name,
    qty: values.quantity.toNumber(),
    min: values.minimum.toNumber(),
    unit: command.unit,
  });
  return demoSchema.parse(state);
}
