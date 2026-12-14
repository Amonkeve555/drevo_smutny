import { Suspense } from "react";
import { Workspace } from "@/features/dashboard/workspace";
export default function HistoryPage() {
  return (
    <Suspense fallback={<main>Načítání historie…</main>}>
      <Workspace section="history" />
    </Suspense>
  );
}
