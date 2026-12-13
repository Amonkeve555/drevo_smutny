import { Suspense } from "react";
import { Workspace } from "@/features/dashboard/workspace";
export default async function OrderPage({
  params,
}: {
  params: Promise<{ orderId: string }>;
}) {
  const { orderId } = await params;
  return (
    <Suspense fallback={<main>Načítání zakázky…</main>}>
      <Workspace section="orders" orderId={orderId} />
    </Suspense>
  );
}
