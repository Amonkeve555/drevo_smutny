import { Suspense } from "react";
import { Workspace } from "@/features/dashboard/workspace";
export default function OrdersPage() {
  return (
    <Suspense fallback={<main>Načítání zakázek…</main>}>
      <Workspace section="orders" />
    </Suspense>
  );
}
