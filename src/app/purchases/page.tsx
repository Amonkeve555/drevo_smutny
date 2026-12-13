import { Suspense } from "react";
import { Workspace } from "@/features/dashboard/workspace";
export default function PurchasesPage() {
  return (
    <Suspense fallback={<main>Načítání nákupu…</main>}>
      <Workspace section="purchasing" />
    </Suspense>
  );
}
