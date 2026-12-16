"use client";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { usePathname } from "next/navigation";
import { isWorkspacePath } from "@/workspace-path";
import { CloudStore } from "./cloud-store";
const MAIL_SYNC_INTERVAL = 5 * 60_000;
type Account = { id: string; email: string } | null;
const Context = createContext<{
  store: CloudStore | null;
  version: number;
  account: Account;
}>({
  store: null,
  version: 0,
  account: null,
});
export const useCloudStore = () => useContext(Context).store;
export const useAccount = () => useContext(Context).account;
export function CloudProvider({
  enabled,
  account,
  children,
}: {
  enabled: boolean;
  account: Account;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const [version, render] = useState(0);
  const [store] = useState(() =>
    enabled
      ? new CloudStore(
          (...args) => fetch(...args),
          () => render((value) => value + 1),
        )
      : null,
  );
  useEffect(() => {
    // Public pages and unknown URLs must not initialize a workspace.
    if (enabled && account && isWorkspacePath(pathname)) void store?.load();
  }, [enabled, store, account, pathname]);
  useEffect(() => {
    if (!store) return;
    const protectDraft = (event: BeforeUnloadEvent) => {
      if (store.pending || store.failedWrite) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", protectDraft);
    return () => window.removeEventListener("beforeunload", protectDraft);
  }, [store]);
  useEffect(() => {
    if (!store) return;
    // New mail arrives on its own while the app is open in a visible tab.
    let last = 0;
    const tick = () => {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - last < MAIL_SYNC_INTERVAL) return;
      if (store.autoSyncMail()) last = Date.now();
    };
    const timer = setInterval(tick, 30_000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [store]);
  return (
    <Context.Provider value={{ store, version, account }}>
      {children}
    </Context.Provider>
  );
}
