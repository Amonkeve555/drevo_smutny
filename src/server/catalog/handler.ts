import { applyCatalogCommand, catalogCommandSchema } from "@/domain/catalog";
import {
  handleDemoCommand,
  type DemoCommandPersistence,
} from "@/server/demo/command-handler";
export const handleCatalogCommand = (
  request: Request,
  persistence: DemoCommandPersistence,
) =>
  handleDemoCommand(
    request,
    persistence,
    catalogCommandSchema,
    applyCatalogCommand,
  );
