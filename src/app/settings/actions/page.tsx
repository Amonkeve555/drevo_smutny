import { Suspense } from "react";
import { Workspace } from "@/features/dashboard/workspace";
export default function ActionsPage() {
  return (
    <Suspense fallback={<main>Načítání schvalování…</main>}>
      <Workspace section="actions" />
    </Suspense>
  );
}
