import { Suspense } from "react";
import { Workspace } from "@/features/dashboard/workspace";
export default async function CasePage({
  params,
}: {
  params: Promise<{ quoteId: string }>;
}) {
  const { quoteId } = await params;
  return (
    <Suspense fallback={<main>Načítání zakázky…</main>}>
      <Workspace section="case" quoteId={quoteId} />
    </Suspense>
  );
}
