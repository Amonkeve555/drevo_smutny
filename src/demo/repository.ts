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
import { applyOrderCommand, type OrderCommand } from "@/domain/orders";
import { applyCatalogCommand, type CatalogCommand } from "@/domain/catalog";
import { applySettingsCommand, type SettingsCommand } from "@/domain/settings";
import { applyCaseCommand, type CaseCommand } from "@/domain/cases";
import type { MailCommand } from "@/domain/mail-sync";
import { applyStockEffects } from "@/domain/stock";
import {
  applyAssistantCommand,
  type AssistantCommand,
} from "@/domain/assistant";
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
    readOnly: cloud?.snapshot?.role === "viewer",
    canReset: !cloud || cloud.snapshot?.role === "owner",
    workspaceName: cloud?.snapshot?.workspaceName,
    workspaceKind: cloud?.snapshot?.workspaceKind,
    role: cloud?.snapshot?.role,
    tenantId: cloud?.snapshot?.tenantId,
    selectionVersion: cloud?.snapshot?.selectionVersion,
    ready: cloud ? ready && !!cloud.snapshot : ready,
    save: async (state: DemoState) =>
      cloud ? (await cloud.update(() => state)).error : saveDemoSnapshot(state),
    update: async (command: (state: DemoState) => DemoState) =>
      cloud ? cloud.update(command) : updateDemoSnapshot(command),
    executeAssistant: async (command: AssistantCommand) =>
      cloud
        ? cloud.executeAssistant(command)
        : updateDemoSnapshot((state) => applyAssistantCommand(state, command)),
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
    executeOrder: async (command: OrderCommand) =>
      cloud
        ? cloud.executeOrder(command)
        : updateDemoSnapshot((state) => applyOrderCommand(state, command)),
    executeCatalog: async (command: CatalogCommand) =>
      cloud
        ? cloud.executeCatalog(command)
        : updateDemoSnapshot((state) => applyCatalogCommand(state, command)),
    executeSettings: async (command: SettingsCommand) =>
      cloud ? cloud.executeSettings(command) : updateSettingsSnapshot(command),
    executeMail: async (command: MailCommand, files: File[] = []) =>
      cloud
        ? cloud.executeMail(command, files)
        : {
            state: null,
            error: "Připojení e-mailu je dostupné jen v cloudové verzi.",
            report: {} as Record<string, unknown>,
          },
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
    const next = demoSchema.parse(
      applyStockEffects(current.state, command(current.state)),
    );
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

/** Web Crypto is async; compare raw storage again before committing to protect concurrent local edits. */
async function updateSettingsSnapshot(
  command: SettingsCommand,
): Promise<{ state: DemoState | null; error: string | null }> {
  try {
    const raw = localStorage.getItem(DEMO_STORAGE_KEY);
    const current = readDemoSnapshot(raw);
    if (current.error) return { state: null, error: current.error };
    const next = await applySettingsCommand(current.state, command);
    if (localStorage.getItem(DEMO_STORAGE_KEY) !== raw)
      return {
        state: null,
        error:
          "Ukázková data se během potvrzení změnila. Zkontrolujte aktuální stav.",
      };
    const error = saveDemoSnapshot(next);
    return { state: error ? null : next, error };
  } catch (error) {
    return {
      state: null,
      error:
        error instanceof Error && !("issues" in error)
          ? error.message
          : "Ukázková data se nepodařilo obnovit.",
    };
  }
}
