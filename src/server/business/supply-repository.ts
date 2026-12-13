import { z } from "zod";
import type { DemoState } from "@/demo/schema";
import type { BusinessRpc } from "./repository";
import { fromBusinessRecords } from "./records";
import { toSupplyRecords, fromSupplyRecords } from "./supply-records";
export class SupplyRepository {
  constructor(private rpc: BusinessRpc) {}
  async load() {
    for (let attempt = 0; attempt < 3; attempt++) {
      const response = await this.rpc("get_supply_workspace");
      if (response.error) throw new Error("Supply workspace unavailable");
      const meta = z
          .object({
            tenantId: z.uuid(),
            revision: z.number().int().nonnegative(),
          })
          .parse(response.data),
        data = response.data as Record<string, unknown>;
      if (data.supplyRecords)
        return { ...meta, state: fromSupplyRecords(data.supplyRecords) };
      const state = data.records
        ? fromBusinessRecords(data.records)
        : (data.legacyState as DemoState);
      const migration = await this.rpc("migrate_supply_workspace", {
        expected_revision: meta.revision,
        payload: toSupplyRecords(state),
      });
      if (migration.error) throw new Error("Supply migration failed");
    }
    throw new Error("Supply workspace changed during migration");
  }
  async save(revision: number, state: DemoState, reset = false) {
    try {
      const payload = toSupplyRecords(state),
        canonical = fromSupplyRecords(payload);
      const response = await this.rpc(
        reset ? "reset_supply_workspace" : "save_supply_workspace",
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
