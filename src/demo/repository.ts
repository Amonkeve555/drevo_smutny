"use client";
import { useMemo, useSyncExternalStore } from "react";
import { demoSchema, readDemoSnapshot, type DemoState } from "./schema";
import { useCloudStore } from "./cloud-provider";
import {
  applyInventoryCommand,
  type InventoryCommand,
} from "@/domain/inventory";
import {
  applyPurchaseCommand,
  type PurchaseCommand,
} from "@/domain/purchasing";
import {
  applyDeliveryCommand,
  type DeliveryCommand,
} from "@/domain/deliveries";
import { applyCaseCommand, type CaseCommand } from "@/domain/cases";
export const DEMO_STORAGE_KEY = "businessHubV08Demo";
const EVENT = "business-hub-demo-change";
function subscribe(notify: () => void) {
  window.addEventListener("storage", notify);
  window.addEventListener(EVENT, notify);
  return () => {
    window.removeEventListener("storage", notify);
    window.removeEventListener(EVENT, notify);
  };
}
const UNAVAILABLE = "__storage_unavailable__";
function getSnapshot() {
  try {
    return localStorage.getItem(DEMO_STORAGE_KEY);
  } catch {
    return UNAVAILABLE;
  }
}
export function useDemoRepository() {
  const cloud = useCloudStore();
  const raw = useSyncExternalStore(
    subscribe,
    cloud ? () => null : getSnapshot,
    () => null,
  );
  const snapshot = useMemo(
    () =>
      raw === UNAVAILABLE
        ? {
            ...readDemoSnapshot(null),
            error:
              "Prohlížeč nepovoluje ukládání ukázkových dat. Změny nemusí zůstat zachovány.",
          }
        : readDemoSnapshot(raw),
    [raw],
  );
  const ready = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  return {
    ...snapshot,
    ...(cloud && ready
      ? { state: cloud.snapshot?.state ?? snapshot.state, error: cloud.error }
      : {}),
    cloud: !!cloud,
    ready: cloud ? ready && !!cloud.snapshot : ready,
    save: async (state: DemoState) =>
      cloud ? (await cloud.update(() => state)).error : saveDemoSnapshot(state),
    update: async (command: (state: DemoState) => DemoState) =>
      cloud ? cloud.update(command) : updateDemoSnapshot(command),
    executeInventory: async (command: InventoryCommand) =>
      cloud
        ? cloud.executeInventory(command)
        : updateDemoSnapshot((state) => applyInventoryCommand(state, command)),
    executePurchase: async (command: PurchaseCommand) =>
      cloud
        ? cloud.executePurchase(command)
        : updateDemoSnapshot((state) => applyPurchaseCommand(state, command)),
    executeDelivery: async (command: DeliveryCommand) =>
      cloud
        ? cloud.executeDelivery(command)
        : updateDemoSnapshot((state) => applyDeliveryCommand(state, command)),
    executeCase: async (command: CaseCommand) =>
      cloud
        ? cloud.executeCase(command)
        : updateDemoSnapshot((state) => applyCaseCommand(state, command)),
  };
}
export function saveDemoSnapshot(state: DemoState): string | null {
  try {
    localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(state));
    window.dispatchEvent(new Event(EVENT));
    return null;
  } catch {
    return "Ukázková data se nepodařilo uložit. Zkontrolujte nastavení úložiště prohlížeče.";
  }
}

/** Apply commands to the latest validated snapshot, never a stale component copy. */
export function updateDemoSnapshot(command: (state: DemoState) => DemoState): {
  state: DemoState | null;
  error: string | null;
} {
  try {
    const current = readDemoSnapshot(localStorage.getItem(DEMO_STORAGE_KEY));
    if (current.error) return { state: null, error: current.error };
    const next = demoSchema.parse(command(current.state));
    const error = saveDemoSnapshot(next);
    return { state: error ? null : next, error };
  } catch (error) {
    return {
      state: null,
      error:
        error instanceof Error && !("issues" in error)
          ? error.message
          : "Ukázková data se nepodařilo uložit.",
    };
  }
}
