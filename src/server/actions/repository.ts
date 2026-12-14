import { SimulationProcessor } from "./processor";
import type { BusinessRpc } from "@/server/business/repository";
import type { WorkspaceScope } from "@/domain/workspace-access";
import {
  actionListSchema,
  actionProposalSchema,
  type ActionCommand,
} from "@/domain/action-approvals";
export class ActionRepository {
  constructor(private rpc: BusinessRpc) {}
  private args(scope: WorkspaceScope) {
    return {
      expected_tenant: scope.tenantId,
      expected_selection: scope.selectionVersion,
    };
  }
  async list(scope: WorkspaceScope, before: string | null, limit: number) {
    const r = await this.rpc("list_action_proposals", {
      ...this.args(scope),
      before_id: before,
      page_size: limit,
    });
    if (r.error) throw Error("Action list unavailable");
    return actionListSchema.parse(r.data);
  }
  async get(scope: WorkspaceScope, id: string) {
    const r = await this.rpc("get_action_proposal", {
      ...this.args(scope),
      proposal: id,
    });
    if (r.error) throw Error("Action unavailable");
    return actionProposalSchema.parse(r.data);
  }
  async mutate(scope: WorkspaceScope, command: ActionCommand) {
    if (command.kind === "simulate" || command.kind === "reconcile") {
      await new SimulationProcessor(this.rpc).execute(scope, command);
      return this.get(scope, command.id);
    }
    const r = await this.rpc("mutate_action_proposal", {
      ...this.args(scope),
      command,
    });
    if (r.error) throw Error("Action change unconfirmed");
    return actionProposalSchema.parse(r.data);
  }
}
