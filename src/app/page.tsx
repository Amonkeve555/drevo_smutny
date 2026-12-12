import { Suspense } from "react";
import { Workspace } from "@/features/dashboard/workspace";
import { Landing } from "@/features/landing/landing";
import { cloudEnabled } from "@/server/supabase/config";
import { currentAccount } from "@/server/supabase/account";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ signedOut?: string }>;
}) {
  if (cloudEnabled() && !(await currentAccount())) {
    const params = await searchParams;
    return <Landing signedOut={params.signedOut === "1"} />;
  }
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
