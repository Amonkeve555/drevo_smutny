import { cache } from "react";
import { cloudEnabled } from "./config";
import { serverSupabase } from "./client";
import { verifiedUser } from "./verified-user";

/** Deduplicate verified identity only within the current React server request. */
export const currentAccount = cache(async () => {
  if (!cloudEnabled()) return null;
  const user = await verifiedUser(await serverSupabase());
  return user ? { id: user.id, email: user.email ?? "Přihlášený účet" } : null;
});
