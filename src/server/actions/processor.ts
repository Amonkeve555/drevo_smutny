import { z } from "zod";
import type { BusinessRpc } from "@/server/business/repository";
import type { WorkspaceScope } from "@/domain/workspace-access";
import type { ActionCommand } from "@/domain/action-approvals";
type Reviewed = Extract<ActionCommand, { kind: "simulate" | "reconcile" }>;
export type SimulationLease = {
  scope: WorkspaceScope;
  command: Reviewed;
  token: string;
};
/** Only a known no-effect failure may schedule a retry. Unknown failures require reconciliation. */
export class RetryableSimulationError extends Error {}
export class SimulationProcessor {
  constructor(
    private rpc: BusinessRpc,
    private perform?: (lease: SimulationLease) => Promise<void>,
  ) {}
  private async step(
    scope: WorkspaceScope,
    command: Reviewed,
    operation: string,
    extra: Record<string, unknown> = {},
  ) {
    const { kind, ...review } = command;
    void kind;
    const response = await this.rpc("process_simulation_job", {
      expected_tenant: scope.tenantId,
      expected_selection: scope.selectionVersion,
      command: { ...review, operation, ...extra },
    });
    if (response.error) throw Error("Simulation processing unconfirmed");
    return response.data;
  }
  async execute(scope: WorkspaceScope, command: Reviewed) {
    if (command.kind === "reconcile") {
      await this.step(scope, command, "reconcile");
      return;
    }
    const claim = z
      .object({ token: z.uuid().nullable() })
      .parse(await this.step(scope, command, "claim"));
    if (!claim.token) return;
    const lease = { scope, command, token: claim.token };
    try {
      if (this.perform) await this.perform(lease);
      else {
        const result = z
          .object({ accepted: z.boolean() })
          .parse(
            await this.step(scope, command, "receipt", { token: claim.token }),
          );
        if (!result.accepted) return;
      }
    } catch (error) {
      await this.step(scope, command, "fail", {
        token: claim.token,
        uncertain: !(error instanceof RetryableSimulationError),
      });
      return;
    }
    // Completion is independent of the mock receipt transaction. A lost response must not trigger another effect.
    await this.step(scope, command, "complete", { token: claim.token });
  }
}
