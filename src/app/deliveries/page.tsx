import { Suspense } from "react";
import { Workspace } from "@/features/dashboard/workspace";
export default function DeliveriesPage() {
  return (
    <Suspense fallback={<main>Načítání rozvozů…</main>}>
      <Workspace section="deliveries" />
    </Suspense>
  );
}
