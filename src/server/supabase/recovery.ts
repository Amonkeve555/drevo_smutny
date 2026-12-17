import { createClient } from "@supabase/supabase-js";
import { home } from "@/features/landing/site";
import { supabaseConfig } from "./config";

export const recoveryVerifier = "untangle-pkce";
export const recoveryCode = "untangle-code";

export function recoveryOrigin(origin: string) {
  return (
    origin === new URL(home).origin ||
    origin === "https://business-hub-weld.vercel.app" ||
    origin === "https://business-hub-aib-iz.vercel.app" ||
    (origin === "http://127.0.0.1:3000" &&
      process.env.SUPABASE_URL === "http://127.0.0.1:54329")
  );
}

// Each call starts without an application session. Only the PKCE verifier
// crosses requests. Recovery access and refresh tokens stay in this Map.
export function recoveryClient(verifier?: string) {
  const { url, key } = supabaseConfig();
  const storageKey = "untangle-recovery";
  const verifierKey = storageKey + "-code-verifier";
  const store = new Map<string, string>();
  let issuedVerifier: string | undefined;
  if (verifier) store.set(verifierKey, verifier);
  const { auth } = createClient(url, key, {
    auth: {
      flowType: "pkce",
      autoRefreshToken: false,
      detectSessionInUrl: false,
      storageKey,
      storage: {
        getItem: (name) => store.get(name) ?? null,
        setItem(name, value) {
          // Keep the response cookie shape independent of address-specific
          // provider errors, even when the SDK immediately clears storage.
          if (name === verifierKey) issuedVerifier = value;
          store.set(name, value);
        },
        removeItem(name) {
          store.delete(name);
        },
      },
    },
  });
  return { auth, verifier: () => issuedVerifier };
}
