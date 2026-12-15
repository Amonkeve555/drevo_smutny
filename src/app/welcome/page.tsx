import { Landing, landingMetadata } from "@/features/landing/landing";
import { currentAccount } from "@/server/supabase/account";

export const metadata = landingMetadata;

export default async function Welcome() {
  return <Landing signedIn={!!(await currentAccount())} />;
}
