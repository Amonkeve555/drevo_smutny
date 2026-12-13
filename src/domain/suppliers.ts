import type { DemoState } from "@/demo/schema";
import { demoProducts, normalizeCaseState } from "@/demo/case-adapter";
import { demoSuppliers, purchaseHref } from "./purchasing";
import { inventoryHref, quantity } from "./inventory";
export const supplierDirectory = [
  {
    id: "supplier-a",
    name: demoSuppliers[0],
    description: "Modřín, KVH, palubky",
    focus: "Dřevo a konstrukční materiál",
  },
  {
    id: "supplier-b",
    name: demoSuppliers[1],
    description: "OSB a příslušenství",
    focus: "Stavební materiál a příslušenství",
  },
] as const;
export const supplierHref = (id?: string) =>
  `/settings/suppliers${id ? `?supplier=${encodeURIComponent(id)}` : ""}`;
/** Exact fixture supplier labels are a legacy adapter boundary, never fuzzy matching or real contacts. */
export function supplierRows(source: DemoState) {
  const state = normalizeCaseState(source);
  return supplierDirectory.map((supplier) => ({
    ...supplier,
    products: demoProducts
      .filter((product) => product.supplier === supplier.name)
      .map((product) => ({ ...product, href: inventoryHref(product.id) })),
    purchases: state.purchases
      .filter((purchase) => purchase.supplier === supplier.name)
      .map((purchase) => ({
        ...purchase,
        quantityLabel:
          purchase.quantity !== undefined && purchase.unit
            ? `${quantity(purchase.quantity)} ${purchase.unit}`
            : purchase.qty,
        href: purchaseHref(purchase.id),
      })),
  }));
}
