import { z } from "zod";
import type { DemoState } from "@/demo/schema";
import type { BusinessRpc } from "./repository";
import { fromBusinessRecords } from "./records";
import { fromSupplyRecords } from "./supply-records";
import { fromDeliveryRecords } from "./delivery-records";
import { toMailRecords, fromMailRecords } from "./mail-records";

export class MailRepository {
  constructor(private rpc: BusinessRpc) {}
  async load() {
    for (let attempt = 0; attempt < 3; attempt++) {
      const response = await this.rpc("get_mail_workspace");
      if (response.error) throw new Error("Mail workspace unavailable");
      const meta = z
        .object({
          tenantId: z.uuid(),
          revision: z.number().int().nonnegative(),
        })
        .parse(response.data);
      const data = response.data as Record<string, unknown>;
      if (data.mailRecords)
        return { ...meta, state: fromMailRecords(data.mailRecords) };
      const state = data.deliveryRecords
        ? fromDeliveryRecords(data.deliveryRecords)
        : data.supplyRecords
          ? fromSupplyRecords(data.supplyRecords)
          : data.records
            ? fromBusinessRecords(data.records)
            : (data.legacyState as DemoState);
      const migration = await this.rpc("migrate_mail_workspace", {
        expected_revision: meta.revision,
        payload: toMailRecords(state),
      });
      if (migration.error) throw new Error("Mail migration failed");
    }
    throw new Error("Mail workspace changed during migration");
  }
  async save(revision: number, state: DemoState, reset = false) {
    try {
      const payload = toMailRecords(state),
        canonical = fromMailRecords(payload);
      const response = await this.rpc(
        reset ? "reset_mail_workspace" : "save_mail_workspace",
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
