import { Suspense } from "react";
import { Workspace } from "@/features/dashboard/workspace";
export default function AccessPage() {
  return (
    <Suspense fallback={<main>Načítání přehledu přístupů…</main>}>
      <Workspace section="access" />
    </Suspense>
  );
}
