import { applyCaseCommand, caseCommandSchema } from "@/domain/cases";
import {
  handleDemoCommand,
  type DemoCommandPersistence,
} from "@/server/demo/command-handler";
export type {
  DemoCommandPersistence as CasePersistence,
  DemoCommandSnapshot as CaseSnapshot,
} from "@/server/demo/command-handler";
export const handleCaseCommand = (
  request: Request,
  persistence: DemoCommandPersistence,
) =>
  handleDemoCommand(request, persistence, caseCommandSchema, applyCaseCommand);
