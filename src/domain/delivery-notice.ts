import type { DemoState } from "@/demo/schema";
import { normalizeCaseState } from "@/demo/case-adapter";
import { formatRunDate, normalizeRuns } from "./delivery-runs";
import { replyAddress } from "./mail-sync";

const shortTime = (time: string) => time.replace(/^0(\d)/, "$1");

/**
 * Prepared delivery notice for a customer: address (from the inquiry e-mail
 * when the order came from one), subject and text. Nothing is sent here; the
 * person reviews the text and sends it from their own mail program.
 */
export function deliveryNotice(
  source: DemoState,
  runId: string,
  stopId: string,
  sender: string,
) {
  const state = normalizeRuns(normalizeCaseState(source));
  const run = state.deliveryRuns?.find((run) => run.id === runId);
  if (!run || !run.stops.includes(stopId)) return null;
  const order = state.orders.find((order) => order.id === stopId);
  const manual = state.manualStops?.find((stop) => stop.id === stopId);
  if (!order && !manual) return null;
  const quote = order
    ? state.quotes.find((quote) => quote.id === order.quoteId)
    : undefined;
  const mail = quote ? state.mails[quote.mail] : undefined;
  const to = mail ? replyAddress(mail) : null;
  const window = run.windows?.[stopId];
  const reference = order
    ? [order.number ?? order.quoteId, order.name].filter(Boolean).join(", ")
    : manual!.title;
  const when = `${formatRunDate(run.date)}${
    window ? ` mezi ${shortTime(window.from)} a ${shortTime(window.to)}` : ""
  }`;
  const driver = run.driver?.trim();
  const lines = [
    "Dobrý den,",
    "",
    `${manual?.kind === "pickup" ? "pro zboží si přijedeme" : "zboží vám přivezeme"} ${when}${
      (order?.place ?? manual?.place)
        ? ` na adresu ${order?.place ?? manual?.place}`
        : ""
    }.`,
    `Týká se: ${reference}.`,
    ...(driver
      ? [
          `Řidič: ${driver}${run.driverPhone?.trim() ? `, tel. ${run.driverPhone.trim()}` : ""}.`,
        ]
      : []),
    "Pokud vám termín nevyhovuje, dejte nám prosím vědět.",
    "",
    "S pozdravem",
    sender,
  ];
  return {
    to,
    subject: `Avízo ${manual?.kind === "pickup" ? "vyzvednutí" : "dodání"} – ${order?.number ?? order?.quoteId ?? manual!.title}`,
    body: lines.join("\n"),
    notifiedAt: run.notified?.[stopId] ?? null,
  };
}
export type DeliveryNotice = NonNullable<ReturnType<typeof deliveryNotice>>;

/** mailto: link that opens the person's own mail program with the reviewed text. */
export function mailtoHref(notice: {
  to: string | null;
  subject: string;
  body: string;
}) {
  const query = `subject=${encodeURIComponent(notice.subject)}&body=${encodeURIComponent(notice.body)}`;
  return `mailto:${notice.to ? encodeURIComponent(notice.to).replace("%40", "@") : ""}?${query}`;
}
