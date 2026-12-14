import { cloudEnabled } from "@/server/supabase/config";
import { serverSupabase } from "@/server/supabase/client";
import { AccessReviewRepository } from "@/server/access/repository";
import { handleAccessReview } from "@/server/access/handler";
export const dynamic = "force-dynamic";
async function handle(request: Request) {
  if (!cloudEnabled())
    return Response.json(
      { error: "Přihlášený prostor není dostupný." },
      { status: 404, headers: { "Cache-Control": "private, no-store" } },
    );
  const client = await serverSupabase(),
    repository = new AccessReviewRepository((name, args) =>
      client.rpc(name, args),
    );
  return handleAccessReview(request, {
    async authorize() {
      const {
        data: { user },
        error,
      } = await client.auth.getUser();
      return !!user && !error && !user.is_anonymous;
    },
    get: (...args) => repository.get(...args),
    mutate: (...args) => repository.mutate(...args),
  });
}
export const GET = handle;
export const POST = handle;
