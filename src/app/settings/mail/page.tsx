import { Suspense } from "react";
import { Workspace } from "@/features/dashboard/workspace";
export default function MailSettingsPage() {
  return (
    <Suspense
      fallback={
        <main>
          <p>Načítání nastavení…</p>
        </main>
      }
    >
      <Workspace section="mail-settings" />
    </Suspense>
  );
}
