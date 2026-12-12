import { Suspense } from "react";
import { Workspace } from "@/features/dashboard/workspace";
export default function InboxPage() {
  return (
    <Suspense
      fallback={
        <main>
          <p>Načítání schránky…</p>
        </main>
      }
    >
      <Workspace section="inbox" />
    </Suspense>
  );
}
