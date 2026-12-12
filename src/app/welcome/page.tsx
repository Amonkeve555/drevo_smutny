import type { Metadata } from "next";
import { Landing } from "@/features/landing/landing";
import { currentAccount } from "@/server/supabase/account";
export const metadata: Metadata = {
  title: "Business Hub | Méně přepínání. Více přehledu.",
};
export default async function Welcome() {
  return <Landing signedIn={!!(await currentAccount())} />;
}
