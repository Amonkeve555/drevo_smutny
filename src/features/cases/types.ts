import type { Dispatch, ReactNode, SetStateAction } from "react";
import type { DemoQuote, DemoState } from "@/demo/schema";
import type { caseTotals, CaseCommand } from "@/domain/cases";
export type SimpleCaseAction =
  | "approve-quote"
  | "revise"
  | "confirm"
  | "prepare-purchases"
  | "approve-reply"
  | "plan"
  | "dispatch"
  | "deliver";
export interface CaseViewProps {
  state: DemoState;
  quoteId: string;
  quote: DemoQuote;
  mail: DemoState["mails"][number];
  order: DemoState["orders"][number] | undefined;
  purchases: DemoState["purchases"];
  totals: ReturnType<typeof caseTotals>;
  shortages: string[];
  locked: boolean;
  blocked: boolean;
  ready: boolean;
  planned: boolean;
  pending: number;
  drafts: Record<string, string>;
  errors: Record<string, string>;
  verified: boolean;
  setVerified: Dispatch<SetStateAction<boolean>>;
  documentName: string;
  setDocumentName: Dispatch<SetStateAction<string>>;
  next: { label: string; section: string };
  go(section: string): void;
  run(command: CaseCommand, message?: string): Promise<boolean>;
  field(key: string, value: string, command: CaseCommand): Promise<void>;
  action(kind: SimpleCaseAction, message: string): Promise<boolean>;
  sourceLink: ReactNode;
  approveActions: ReactNode;
}
