"use client";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { CloudStore } from "./cloud-store";
const Context = createContext<{ store: CloudStore | null; version: number }>({
  store: null,
  version: 0,
});
export const useCloudStore = () => useContext(Context).store;
export function CloudProvider({
  enabled,
  children,
}: {
  enabled: boolean;
  children: ReactNode;
}) {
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
    // Login does not load or initialize business data.
    if (enabled && location.pathname !== "/login") void store?.load();
  }, [enabled, store]);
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
  return (
    <Context.Provider value={{ store, version }}>{children}</Context.Provider>
  );
}
