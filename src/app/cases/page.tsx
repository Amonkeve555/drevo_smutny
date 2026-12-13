import { Suspense } from "react";
import { Workspace } from "@/features/dashboard/workspace";
export default function CasesPage() {
  return (
    <Suspense fallback={<main>Načítání zakázek…</main>}>
      <Workspace section="case" />
    </Suspense>
  );
}
