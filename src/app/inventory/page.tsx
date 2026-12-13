import { Suspense } from "react";
import { Workspace } from "@/features/dashboard/workspace";
export default function InventoryPage() {
  return (
    <Suspense fallback={<main>Načítání skladu…</main>}>
      <Workspace section="inventory" />
    </Suspense>
  );
}
