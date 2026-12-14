import { demoSchema, type DemoState } from "@/demo/schema";
import { z } from "zod";
import {
  dashboardSummary,
  formatMoney,
  pipelineRows,
  sumNet,
} from "@/domain/dashboard";
export const chatPrompts = [
  "Co dnes vyžaduje pozornost?",
  "Co mám objednat?",
  "Kdo čeká na odpověď?",
  "Jaké jsou rozvozy?",
];
export function answerDemoQuestion(question: string, state: DemoState) {
  const normalized = question.toLocaleLowerCase("cs");
  const includes = (...words: string[]) =>
    words.some((word) => normalized.includes(word));
  let a = "",
    tab = 0;
  if (includes("internet", "web", "online", "vyhledej"))
    a =
      "V tomto prototypu nemám přístup k internetu. V produkční verzi bude možné připojit vyhledávání na webu a uvádět zdroje.";
  else if (includes("sklad", "objednat", "zásob", "nákup", "dodavatel")) {
    a =
      "Nízké zásoby: " +
      (state.stock
        .filter((p) => p.qty < p.min)
        .map((p) => `${p.name} — doplnit ${p.min - p.qty} ${p.unit}`)
        .join("; ") || "žádné") +
      ". Nákupní návrhy: " +
      state.purchases.length +
      ".";
    tab = 3;
  } else if (includes("email", "e-mail", "odpově", "poptáv", "pošt")) {
    a =
      "Nevyřízené e-maily: " +
      (state.mails
        .filter((m) => !m.sent)
        .map((m) => `${m.from} — ${m.subject}`)
        .join("; ") || "žádné") +
      ".";
    tab = 1;
  } else if (includes("rozvoz", "doruč", "logistik", "tras")) {
    a =
      "Plánované zastávky: " +
      (state.route
        .map((i) => state.orders[i]?.place)
        .filter(Boolean)
        .join(", ") || "žádné") +
      ". Účtovaná vzdálenost: " +
      state.km +
      " km.";
    tab = 5;
  } else if (
    includes("zakáz", "nabíd", "marž", "kalkul", "obrat", "zákazník")
  ) {
    const rows = pipelineRows(state).filter((row) => row.stage < 6);
    a =
      "Aktivní případy: " +
      rows.length +
      ". Hodnota evidovaných kalkulací bez DPH: " +
      formatMoney(sumNet(rows)) +
      ".";
    tab = 11;
  } else if (includes("dnes", "pozornost", "přehled")) {
    const summary = dashboardSummary(state);
    a = `Nevyřízené e-maily: ${summary.pending}. Nízké zásoby: ${summary.lowStock}. Plánované zastávky: ${summary.stops}. Nákupní návrhy ke schválení: ${state.purchases.filter((p) => !p.approved).length}.`;
  } else
    a =
      "Toto je ukázkový chat založený na pravidlech, nikoli živý jazykový model. Zkuste se zeptat na e-maily, zakázky, sklad, nákup nebo rozvozy.";
  return { q: question, a, tab };
}

const turnId = z.string().regex(/^[A-Za-z0-9_-]{1,120}$/);
export const assistantCommandSchema = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("assistant-ask"),
      requestId: turnId,
      question: z.string().trim().min(1).max(4000),
    })
    .strict(),
  z
    .object({
      kind: z.literal("assistant-clear"),
      expectedTurnIds: z.array(turnId),
    })
    .strict(),
]);
export type AssistantCommand = z.infer<typeof assistantCommandSchema>;
export function applyAssistantCommand(
  source: DemoState,
  input: AssistantCommand,
): DemoState {
  const state = demoSchema.parse(source),
    command = assistantCommandSchema.parse(input);
  if (command.kind === "assistant-clear") {
    if (!state.chat.length) return state;
    const ids = state.chat.map((turn) => turn.id);
    if (JSON.stringify(ids) !== JSON.stringify(command.expectedTurnIds))
      throw new Error("Konverzace se změnila. Zkontrolujte aktuální zprávy.");
    return { ...state, chat: [] };
  }
  const existing = state.chat.find((turn) => turn.id === command.requestId);
  if (existing) {
    if (existing.q !== command.question)
      throw new Error("Tento požadavek už patří jiné zprávě.");
    return state;
  }
  return demoSchema.parse({
    ...state,
    chat: [
      ...state.chat,
      { ...answerDemoQuestion(command.question, state), id: command.requestId },
    ],
  });
}
