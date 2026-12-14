import { z } from "zod";
import type { DemoState } from "@/demo/schema";
import type { BusinessRpc } from "./repository";
import { fromBusinessRecords } from "./records";
import { fromSupplyRecords } from "./supply-records";
import { fromDeliveryRecords } from "./delivery-records";
import { fromMailRecords } from "./mail-records";
import { toAssistantRecords, fromAssistantRecords } from "./assistant-records";

export class AssistantRepository {
  constructor(private rpc: BusinessRpc) {}
  async load() {
    for (let attempt = 0; attempt < 3; attempt++) {
      const response = await this.rpc("get_assistant_workspace");
      if (response.error) throw new Error("Assistant workspace unavailable");
      const meta = z
        .object({
          tenantId: z.uuid(),
          revision: z.number().int().nonnegative(),
        })
        .parse(response.data);
      const data = response.data as Record<string, unknown>;
      if (data.assistantRecords)
        return { ...meta, state: fromAssistantRecords(data.assistantRecords) };
      const state = data.mailRecords
        ? fromMailRecords(data.mailRecords)
        : data.deliveryRecords
          ? fromDeliveryRecords(data.deliveryRecords)
          : data.supplyRecords
            ? fromSupplyRecords(data.supplyRecords)
            : data.records
              ? fromBusinessRecords(data.records)
              : (data.legacyState as DemoState);
      const migration = await this.rpc("migrate_assistant_workspace", {
        expected_revision: meta.revision,
        payload: toAssistantRecords(state),
      });
      if (migration.error) throw new Error("Assistant migration failed");
    }
    throw new Error("Assistant workspace changed during migration");
  }
  async save(revision: number, state: DemoState, reset = false) {
    try {
      const payload = toAssistantRecords(state),
        canonical = fromAssistantRecords(payload);
      const response = await this.rpc(
        reset ? "reset_assistant_workspace" : "save_assistant_workspace",
        { expected_revision: revision, payload },
      );
      if (response.error) return { revision: null, error: true };
      if (response.data === null) return { revision: null, error: false };
      if (response.data !== revision + 1)
        return { revision: null, error: true };
      return {
        revision: response.data as number,
        error: false,
        state: canonical,
      };
    } catch {
      return { revision: null, error: true };
    }
  }
}
