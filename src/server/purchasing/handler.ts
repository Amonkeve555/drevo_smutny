import {
  applyPurchaseCommand,
  purchaseCommandSchema,
} from "@/domain/purchasing";
import {
  handleDemoCommand,
  type DemoCommandPersistence,
} from "@/server/demo/command-handler";
export const handlePurchaseCommand = (
  request: Request,
  persistence: DemoCommandPersistence,
) =>
  handleDemoCommand(
    request,
    persistence,
    purchaseCommandSchema,
    applyPurchaseCommand,
  );
