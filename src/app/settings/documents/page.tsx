import { Suspense } from "react";
import { Workspace } from "@/features/dashboard/workspace";
export default function DocumentsPage() {
  return (
    <Suspense fallback={<main>Načítání dokumentů…</main>}>
      <Workspace section="documents" />
    </Suspense>
  );
}
