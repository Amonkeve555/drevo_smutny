import {
  applyInventoryCommand,
  inventoryCommandSchema,
} from "@/domain/inventory";
import {
  handleDemoCommand,
  type DemoCommandPersistence,
} from "@/server/demo/command-handler";
export const handleInventoryCommand = (
  request: Request,
  persistence: DemoCommandPersistence,
) =>
  handleDemoCommand(
    request,
    persistence,
    inventoryCommandSchema,
    applyInventoryCommand,
  );
