import {
  applyDeliveryCommand,
  deliveryCommandSchema,
} from "@/domain/deliveries";
import {
  handleDemoCommand,
  type DemoCommandPersistence,
} from "@/server/demo/command-handler";
export const handleDeliveryCommand = (
  request: Request,
  persistence: DemoCommandPersistence,
) =>
  handleDemoCommand(
    request,
    persistence,
    deliveryCommandSchema,
    applyDeliveryCommand,
  );
