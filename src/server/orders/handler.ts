import { applyOrderCommand, orderCommandSchema } from "@/domain/orders";
import {
  handleDemoCommand,
  type DemoCommandPersistence,
} from "@/server/demo/command-handler";
export const handleOrderCommand = (
  request: Request,
  persistence: DemoCommandPersistence,
) =>
  handleDemoCommand(
    request,
    persistence,
    orderCommandSchema,
    applyOrderCommand,
  );
