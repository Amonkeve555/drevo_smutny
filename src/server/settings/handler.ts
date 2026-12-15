import { applySettingsCommand, settingsCommandSchema } from "@/domain/settings";
import {
  handleDemoCommand,
  type DemoCommandPersistence,
} from "@/server/demo/command-handler";
export const handleSettingsCommand = (
  request: Request,
  persistence: DemoCommandPersistence,
) =>
  handleDemoCommand(
    request,
    persistence,
    settingsCommandSchema,
    applySettingsCommand,
    { stockEffects: false },
  );
