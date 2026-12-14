import {
  applyAssistantCommand,
  assistantCommandSchema,
} from "@/domain/assistant";
import {
  handleDemoCommand,
  type DemoCommandPersistence,
} from "@/server/demo/command-handler";
export const handleAssistantCommand = (
  request: Request,
  persistence: DemoCommandPersistence,
) =>
  handleDemoCommand(
    request,
    persistence,
    assistantCommandSchema,
    applyAssistantCommand,
  );
