import { cloudEnabled } from "@/server/supabase/config";
import { serverSupabase } from "@/server/supabase/client";
import { ActionRepository } from "@/server/actions/repository";
import { handleActions } from "@/server/actions/handler";
export const dynamic = "force-dynamic";
async function handle(request: Request) {
  if (!cloudEnabled())
    return Response.json(
      { error: "Přihlášený prostor není dostupný." },
      { status: 404, headers: { "Cache-Control": "private, no-store" } },
    );
  const client = await serverSupabase(),
    repository = new ActionRepository((name, args) => client.rpc(name, args));
  return handleActions(request, {
    async authorize() {
      const {
        data: { user },
        error,
      } = await client.auth.getUser();
      return !!user && !error && !user.is_anonymous;
    },
    list: (...args) => repository.list(...args),
    get: (...args) => repository.get(...args),
    mutate: (...args) => repository.mutate(...args),
  });
}
export const GET = handle;
export const POST = handle;
