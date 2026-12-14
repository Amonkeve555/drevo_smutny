import { Suspense } from "react";
import { Workspace } from "@/features/dashboard/workspace";
export default function TeamPage() {
  return (
    <Suspense fallback={<main>Načítání týmu…</main>}>
      <Workspace section="team" />
    </Suspense>
  );
}
