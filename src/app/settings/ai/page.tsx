import { Suspense } from "react";
import { Workspace } from "@/features/dashboard/workspace";
export default function AiSettingsPage() {
  return (
    <Suspense
      fallback={
        <main>
          <p>Načítání nastavení…</p>
        </main>
      }
    >
      <Workspace section="ai-settings" />
    </Suspense>
  );
}
