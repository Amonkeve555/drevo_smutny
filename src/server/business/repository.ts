import { z } from "zod";
import type { DemoState } from "@/demo/schema";
import { toBusinessRecords, fromBusinessRecords } from "./records";
const envelope = z.object({
  tenantId: z.uuid(),
  revision: z.number().int().nonnegative(),
});
export type BusinessRpc = (
  name: string,
  args?: Record<string, unknown>,
) => PromiseLike<{ data: unknown; error: unknown }>;
/** RPC transport is injectable; tests execute the real migration on isolated PostgreSQL. */
export class BusinessRepository {
  constructor(private rpc: BusinessRpc) {}
  async load() {
    for (let attempt = 0; attempt < 3; attempt++) {
      const response = await this.rpc("get_business_workspace");
      if (response.error) throw new Error("Business workspace unavailable");
      const meta = envelope.parse(response.data);
      const data = response.data as Record<string, unknown>;
      if (data.records)
        return { ...meta, state: fromBusinessRecords(data.records) };
      if (!data.legacyState) throw new Error("Business workspace invalid");
      const payload = toBusinessRecords(data.legacyState as DemoState);
      const migration = await this.rpc("migrate_business_workspace", {
        expected_revision: meta.revision,
        payload,
      });
      if (migration.error)
        throw new Error("Business workspace migration failed");
      // A concurrent legacy save or first-load migration is reconciled by reading again.
    }
    throw new Error("Business workspace changed during migration");
  }
  async save(revision: number, state: DemoState, reset = false) {
    try {
      const payload = toBusinessRecords(state),
        canonical = fromBusinessRecords(payload);
      const response = await this.rpc(
        reset ? "reset_business_workspace" : "save_business_workspace",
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
