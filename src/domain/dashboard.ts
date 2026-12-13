import Decimal from "decimal.js";
import { caseTotals } from "./cases";
import { caseHref, normalizeCaseState, orderHref } from "@/demo/case-adapter";
import { inboxHref } from "./inbox";
import type { DemoQuote, DemoState } from "@/demo/schema";
export const stages = [
  ["Poptávky", "#8b79e0"],
  ["Kalkulace", "#a18bd7"],
  ["Nabídky", "#6689cc"],
  ["Čeká na sklad", "#cb9455"],
  ["Připraveno", "#747d9c"],
  ["V rozvozu", "#477fc9"],
  ["Dokončeno", "#5548ce"],
] as const;
export type Stage = 0 | 1 | 2 | 3 | 4 | 5 | 6;
export interface PipelineRow {
  id: string;
  customer: string;
  subject: string;
  stage: Stage;
  net: string | null;
  href: string;
  meta: string;
}
export function formatMoney(value: Decimal.Value) {
  const [whole, fraction] = new Decimal(value)
    .toFixed(2, Decimal.ROUND_HALF_UP)
    .split(".");
  const decimals = fraction.replace(/0+$/, "");
  return (
    whole.replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0") +
    (decimals ? "," + decimals : "") +
    " Kč"
  );
}
export const quoteNet = (quote: DemoQuote) =>
  new Decimal(caseTotals(quote).net).toString();
export const sumNet = (rows: PipelineRow[]) =>
  rows.reduce((net, row) => net.plus(row.net ?? 0), new Decimal(0)).toString();
export const prototypeHref = (view: string, index?: number) =>
  `/prototype?view=${view}${index === undefined ? "" : `&index=${index}`}`;
export function destinationForTab(tab: number): string {
  if (tab === 2) return "/orders";
  if (tab === 1) return inboxHref();
  if (tab === 3) return "/inventory";
  if (tab === 4) return "/purchases";
  if (tab === 5) return "/deliveries";
  if (tab === 6) return "/settings/suppliers";
  if (tab === 8) return "/settings";
  if (tab === 0) return "/";
  if (tab === 11) return "/?view=pipeline";
  return prototypeHref(
    (
      {
        1: "inbox",
        2: "orders",
        3: "stock",
        4: "purchases",
        5: "deliveries",
        6: "suppliers",
        8: "settings",
        9: "quotation",
        10: "case",
      } as Record<number, string>
    )[tab] ?? "inbox",
  );
}
export function pipelineRows(source: DemoState): PipelineRow[] {
  const state = normalizeCaseState(source);
  const rows: PipelineRow[] = [];
  const orderStage = (status: DemoState["orders"][number]["status"]): Stage =>
    ({
      Přijato: 1,
      "Čeká na sklad": 3,
      Připraveno: 4,
      "V rozvozu": 5,
      Dokončeno: 6,
    })[status] as Stage;
  state.mails.forEach((mail, i) => {
    if (
      !state.quotes.some((q) =>
        q.mailId ? q.mailId === mail.id : q.mail === i,
      )
    )
      rows.push({
        id: `E-${i + 1}`,
        customer: mail.from,
        subject: mail.subject,
        stage: 0,
        net: null,
        href: inboxHref(mail.id),
        meta: mail.provider,
      });
  });
  state.quotes.forEach((quote) => {
    const order = state.orders.find((o) => o.quoteId === quote.id);
    rows.push({
      id: quote.id,
      customer: quote.customer,
      subject: quote.subject,
      stage: order
        ? orderStage(order.status)
        : quote.state === "Koncept"
          ? 1
          : 2,
      net: quoteNet(quote),
      href: caseHref(quote.id),
      meta: quote.place || "Bez místa",
    });
  });
  state.orders.forEach((order) => {
    if (!order.quoteId || !state.quotes.some((q) => q.id === order.quoteId))
      rows.push({
        id: order.number ?? order.id!,
        customer: order.customer || "Neznámý zákazník",
        subject: order.name,
        stage: orderStage(order.status),
        net: null,
        href: orderHref(state, order.id!),
        meta: order.place || "Bez místa",
      });
  });
  return rows;
}
export function dashboardSummary(state: DemoState) {
  const rows = pipelineRows(state);
  return {
    pending: state.mails.filter((mail) => !mail.sent).length,
    active: rows.filter((row) => row.stage < 6).length,
    lowStock: state.stock.filter((product) => product.qty < product.min).length,
    stops: (state.routeOrderIds ?? state.route).length,
    stages: stages.map((_, i) => rows.filter((row) => row.stage === i).length),
  };
}
export function filterPipeline(
  rows: PipelineRow[],
  stage: string,
  query: string,
) {
  const needle = query.toLocaleLowerCase("cs").trim();
  return rows.filter(
    (row) =>
      (stage === "all" || row.stage === Number(stage)) &&
      (!needle ||
        [row.id, row.customer, row.subject, row.meta].some((v) =>
          v.toLocaleLowerCase("cs").includes(needle),
        )),
  );
}
