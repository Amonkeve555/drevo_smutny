import { z } from "zod";
import {
  workspaceScopeSchema,
  roleSchema,
  type WorkspaceScope,
} from "@/domain/workspace-access";
import type { DemoState } from "@/demo/schema";
import type { BusinessRpc } from "./repository";
import { fromBusinessRecords } from "./records";
import { fromSupplyRecords } from "./supply-records";
import { fromDeliveryRecords } from "./delivery-records";
import { fromMailRecords } from "./mail-records";
import { toAssistantRecords, fromAssistantRecords } from "./assistant-records";
import { diffState, topLevelChanges } from "@/demo/state-changes";

export class TeamRepository {
  constructor(private rpc: BusinessRpc) {}
  async load() {
    for (let attempt = 0; attempt < 3; attempt++) {
      const response = await this.rpc("get_team_workspace");
      if (response.error) throw new Error("Assistant workspace unavailable");
      const meta = z
        .object({
          ...workspaceScopeSchema.shape,
          role: roleSchema,
          workspaceName: z.string(),
          workspaceKind: z.enum(["demo", "empty"]).default("demo"),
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
      const migration = await this.rpc("migrate_team_workspace", {
        expected_tenant: meta.tenantId,
        expected_selection: meta.selectionVersion,
        expected_revision: meta.revision,
        payload: toAssistantRecords(state),
      });
      if (migration.error) throw new Error("Assistant migration failed");
    }
    throw new Error("Assistant workspace changed during migration");
  }
  async save(
    revision: number,
    state: DemoState,
    scope: WorkspaceScope,
    reset = false,
    /** The state stored at `revision`. When given, only changed record sections are sent. */
    base?: DemoState,
  ) {
    try {
      const payload = toAssistantRecords(state),
        canonical = fromAssistantRecords(payload);
      const target = {
        expected_tenant: scope.tenantId,
        expected_selection: scope.selectionVersion,
        expected_revision: revision,
      };
      const previous = base && !reset ? toAssistantRecords(base) : null;
      const patch = previous ? diffState(previous, payload) : null;
      // Changed rows only (e.g. one e-mail), then whole changed sections, then everything:
      // each step is used while the database does not have the newer function yet.
      let response =
        patch && !patch.removed.length
          ? await this.rpc("save_team_workspace_rows", {
              ...target,
              changes: patch.set,
              rows: patch.rows,
            })
          : null;
      if (previous && (!response || missingFunction(response.error)))
        response = await this.rpc("save_team_workspace_changes", {
          ...target,
          changes: topLevelChanges(previous, payload).changes,
        });
      if (!response || missingFunction(response.error))
        response = await this.rpc(
          reset ? "reset_team_workspace" : "save_team_workspace",
          { ...target, payload },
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

/** PostgREST answers PGRST202 when an RPC is not in its schema cache (not installed). */
function missingFunction(error: unknown) {
  return (
    !!error &&
    typeof error === "object" &&
    (error as { code?: unknown }).code === "PGRST202"
  );
}
