import { Suspense } from "react";
import { Workspace } from "@/features/dashboard/workspace";
export default function Page() {
  return (
    <Suspense
      fallback={
        <main>
          <p>Načítání pracovního prostoru…</p>
        </main>
      }
    >
      <Workspace />
    </Suspense>
  );
}
