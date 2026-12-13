import { Suspense } from "react";
import { Workspace } from "@/features/dashboard/workspace";
export default function SettingsPage() {
  return (
    <Suspense fallback={<main>Načítání nastavení…</main>}>
      <Workspace section="settings" />
    </Suspense>
  );
}
