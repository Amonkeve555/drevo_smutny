import { Suspense } from "react";
import { Workspace } from "@/features/dashboard/workspace";
export default function SuppliersPage() {
  return (
    <Suspense fallback={<main>Načítání dodavatelů…</main>}>
      <Workspace section="suppliers" />
    </Suspense>
  );
}
