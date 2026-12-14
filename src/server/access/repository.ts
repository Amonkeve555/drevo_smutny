import type { BusinessRpc } from "@/server/business/repository";
import type { WorkspaceScope } from "@/domain/workspace-access";
import { accessReviewSchema, type AccessCommand } from "@/domain/access-review";
export class AccessReviewRepository {
  constructor(private rpc: BusinessRpc) {}
  private args(scope: WorkspaceScope) {
    return {
      expected_tenant: scope.tenantId,
      expected_selection: scope.selectionVersion,
    };
  }
  async get(scope: WorkspaceScope) {
    const r = await this.rpc("get_access_review", this.args(scope));
    if (r.error) throw Error("Access review unavailable");
    return accessReviewSchema.parse(r.data);
  }
  async mutate(scope: WorkspaceScope, command: AccessCommand) {
    const r = await this.rpc("manage_access_review", {
      ...this.args(scope),
      command,
    });
    if (r.error) throw Error("Access review change unconfirmed");
    return accessReviewSchema.parse(r.data);
  }
}
