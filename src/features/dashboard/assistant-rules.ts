import type { DemoState } from "@/demo/schema";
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
