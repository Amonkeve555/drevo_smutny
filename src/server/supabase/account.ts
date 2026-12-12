import { cache } from "react";
import { cloudEnabled } from "./config";
import { serverSupabase } from "./client";

/** Deduplicate verified identity only within the current React server request. */
export const currentAccount = cache(async () => {
  if (!cloudEnabled()) return null;
  const client = await serverSupabase();
  const {
    data: { user },
    error,
  } = await client.auth.getUser();
  return user && !error && !user.is_anonymous
    ? { id: user.id, email: user.email ?? "Přihlášený účet" }
    : null;
});
