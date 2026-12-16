"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useDemoRepository } from "@/demo/repository";
import {
  approveDemoReply,
  editDemoReply,
  ensureDemoQuote,
  filterRecipientMails,
  inboxRecipients,
  mailRecipient,
} from "@/domain/inbox";
import { caseHref } from "@/demo/case-adapter";
import { Button } from "@/components/ui";
import { Icon } from "@/components/icon";
import { useAiConnection } from "@/features/ai/client";
import { MailSyncButton } from "@/features/mail/sync-button";
import { SendReply } from "@/features/mail/send-reply";
import { replyEnvelope } from "@/domain/mail-sync";
export function Inbox() {
  const repository = useDemoRepository(),
    params = useSearchParams(),
    router = useRouter();
  const recipientAddress = params.get("recipient") ?? undefined;
  const unassigned = params.get("unassigned") === "1";
  const addresses = inboxRecipients(repository.state);
  const filtered = filterRecipientMails(
    repository.state,
    recipientAddress,
    unassigned,
  );
  // Real mailboxes: newest message first. Fictional samples keep their order.
  const realMail = (repository.state.mailboxes ?? []).some(
    (box) => box.connection === "connected",
  );
  const messages = realMail ? [...filtered].reverse() : filtered;
  const recipient = (mail: (typeof repository.state.mails)[number]) =>
    mailRecipient(repository.state, mail) ?? "Adresa není přiřazena";
  const requested = params.get("mail");
  const selected = requested
    ? messages.find((mail) => mail.id === requested)
    : messages[0];
  const [unsaved, setUnsaved] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState(""),
    [error, setError] = useState("");
  const [suggestion, setSuggestion] = useState<{
    id: string;
    text: string;
  } | null>(null);
  const ai = useAiConnection();
  const subject = useRef<HTMLHeadingElement>(null);
  const explicit = params.has("mail");
  const selectedId = selected?.id;
  useEffect(() => {
    if (
      explicit &&
      selectedId &&
      window.matchMedia("(max-width: 760px)").matches
    )
      subject.current?.focus();
  }, [explicit, selectedId]);
  const navigate = (
    id?: string,
    nextAddress = recipientAddress,
    nextUnassigned = unassigned,
  ) => {
    const query = new URLSearchParams();
    if (nextAddress) query.set("recipient", nextAddress);
    if (nextUnassigned) query.set("unassigned", "1");
    if (id) query.set("mail", id);
    setNotice("");
    setError("");
    router.push("/inbox" + (query.size ? `?${query}` : ""), { scroll: false });
  };
  const draftVersions = useRef<Record<string, number>>({});
  const [pending, setPending] = useState(false);
  const changeDraft = async (id: string, value: string) => {
    const version = (draftVersions.current[id] ?? 0) + 1;
    draftVersions.current[id] = version;
    setUnsaved((previous) => ({ ...previous, [id]: value }));
    const result = await repository.update((state) =>
      editDemoReply(state, id, value),
    );
    setError(result.error ?? "");
    setNotice("");
    setUnsaved((previous) => {
      const next = { ...previous };
      if (result.error && draftVersions.current[id] === version)
        next[id] = value;
      else if (draftVersions.current[id] === version) delete next[id];
      return next;
    });
    return !result.error;
  };
  const draft = selected ? (unsaved[selected.id] ?? selected.draft) : "";
  const approve = async () => {
    if (!selected) return;
    setPending(true);
    const result = await repository.update((state) =>
      approveDemoReply(state, selected.id, draft),
    );
    setPending(false);
    setError(result.error ?? "");
    if (!result.error) {
      setNotice("Odpověď schválena. Odeslání pouze simulováno.");
      setUnsaved((previous) => {
        const next = { ...previous };
        delete next[selected.id];
        return next;
      });
    }
  };
  const openQuote = async () => {
    if (!selected) return;
    let index = -1;
    setPending(true);
    const result = await repository.update((state) => {
      const next = ensureDemoQuote(
        editDemoReply(state, selected.id, draft),
        selected.id,
      );
      index = next.quoteIndex;
      return next.state;
    });
    setPending(false);
    setError(result.error ?? "");
    if (!result.error && index >= 0)
      window.location.assign(
        caseHref(result.state!.quotes[index].id, "calculation"),
      );
  };
  const requestSuggestion = async () => {
    if (!selected) return;
    const id = selected.id;
    const answer = await ai.request({ task: "reply", mailId: id });
    if (answer) setSuggestion({ id, text: answer });
  };
  if (!repository.ready)
    return (
      <div className="card inbox-placeholder" role="status">
        Načítání ukázkových zpráv…
      </div>
    );
  const existing =
    selected &&
    repository.state.quotes.find(
      (quote) => repository.state.mails[quote.mail]?.id === selected.id,
    );
  const approved = !!selected?.sent && unsaved[selected.id] === undefined;
  // A message from a connected mailbox gets a real reply instead of the demo approval.
  const live = !!selected && !!replyEnvelope(repository.state, selected.id);
  const liveSent = live && !!selected?.sent;
  return (
    <section className="inbox-workspace" aria-label="E-mailová schránka">
      <div className="inbox-toolbar">
        <div
          className="provider-filters"
          aria-label="Filtrovat podle příjemní adresy"
        >
          <Button
            aria-pressed={!recipientAddress && !unassigned}
            onClick={() => navigate(undefined, "", false)}
          >
            Vše<span>{repository.state.mails.length}</span>
          </Button>
          {addresses.map((address) => (
            <Button
              key={address}
              aria-pressed={recipientAddress === address}
              onClick={() => navigate(undefined, address, false)}
            >
              {address}
              <span>
                {filterRecipientMails(repository.state, address).length}
              </span>
            </Button>
          ))}
          {repository.state.mails.some(
            (mail) => !mailRecipient(repository.state, mail),
          ) && (
            <Button
              aria-pressed={unassigned}
              onClick={() => navigate(undefined, "", true)}
            >
              Bez přiřazené adresy
              <span>
                {filterRecipientMails(repository.state, undefined, true).length}
              </span>
            </Button>
          )}
        </div>
        {repository.cloud ? (
          <MailSyncButton />
        ) : (
          <span className="inbox-demo-label">
            <span />
            Ukázková schránka
          </span>
        )}
      </div>
      <div className="inbox-layout" data-detail={explicit}>
        <div className="card inbox-list">
          <div className="inbox-list-heading">
            <h2>Zprávy</h2>
            <span>{messages.length}</span>
          </div>
          {messages.length ? (
            <ul>
              {messages.map((mail) => (
                <li key={mail.id}>
                  <button
                    className={`mail-list-item${selected?.id === mail.id ? " selected" : ""}`}
                    aria-pressed={selected?.id === mail.id}
                    onClick={() => navigate(mail.id)}
                  >
                    <span className="mail-list-top">
                      <strong>{mail.from}</strong>
                      <span
                        className={`mail-state${mail.sent ? " approved" : ""}`}
                      >
                        {mail.sent ? "Vyřízeno" : "Čeká"}
                      </span>
                    </span>
                    <span className="mail-list-subject">{mail.subject}</span>
                    <span className="mail-list-preview">{mail.body}</span>
                    <span className="mail-provider">
                      <Icon index={1} />
                      {recipient(mail)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <div className="inbox-empty">
              <Icon index={1} />
              <p>Žádné zprávy k zobrazení.</p>
            </div>
          )}
          <div className="inbox-list-footer">
            {realMail
              ? "Připojená schránka · odpovědi až po vašem potvrzení"
              : "Ukázkové schránky · bez živého připojení"}
          </div>
        </div>
        <div className="inbox-reader">
          {selected ? (
            <>
              <Button className="mail-back" onClick={() => navigate()}>
                ← Zpět na zprávy
              </Button>
              <article
                className="card mail-message"
                aria-labelledby="mail-subject"
              >
                <div className="mail-message-meta">
                  <span className="mail-provider">
                    <Icon index={1} />
                    {recipient(selected)}
                  </span>
                  <span className={`mail-state${approved ? " approved" : ""}`}>
                    {approved
                      ? live
                        ? "Odpověď odeslána"
                        : "Odpověď schválena (demo)"
                      : "Čeká na odpověď"}
                  </span>
                </div>
                <h2 ref={subject} id="mail-subject" tabIndex={-1}>
                  {selected.subject}
                </h2>
                <div className="mail-sender">
                  <span className="sender-avatar" aria-hidden="true">
                    {selected.from
                      .split(" ")
                      .slice(0, 2)
                      .map((word) => word[0])
                      .join("")}
                  </span>
                  <div>
                    <strong>{selected.from}</strong>
                    <small>
                      Komu: {recipient(selected)}
                      {live ? "" : " · ukázka"}
                    </small>
                  </div>
                </div>
                <p className="mail-body">{selected.body}</p>
              </article>
              <section
                className="card reply-card"
                aria-labelledby="reply-title"
              >
                <div className="reply-heading">
                  <div>
                    <div className="eyebrow">ODPOVĚĎ ZÁKAZNÍKOVI</div>
                    <h2 id="reply-title">Návrh odpovědi</h2>
                  </div>
                  {!live && (
                    <span className="reply-demo-tag">✦ Ukázkový návrh</span>
                  )}
                </div>
                <p className="reply-description" id="draft-help">
                  {live
                    ? "Text před odesláním zkontrolujte. Odešle se z vaší schránky až po potvrzení."
                    : "Text před schválením zkontrolujte. Žádný skutečný e-mail nebude odeslán."}
                </p>
                <label className="sr-only" htmlFor="draft">
                  Návrh odpovědi
                </label>
                <textarea
                  readOnly={repository.readOnly || liveSent}
                  id="draft"
                  aria-describedby="draft-help"
                  rows={7}
                  value={draft}
                  onChange={(event) =>
                    changeDraft(selected.id, event.target.value)
                  }
                />
                {suggestion?.id === selected.id && (
                  <div className="ai-suggestion">
                    <h3>Návrh AI ke kontrole</h3>
                    <small>
                      Z výchozí fiktivní zprávy. Zkontrolujte shodu s poptávkou.
                    </small>
                    <p>{suggestion.text}</p>
                    <div className="actions">
                      <Button
                        onClick={async () => {
                          if (await changeDraft(selected.id, suggestion.text))
                            setSuggestion(null);
                        }}
                      >
                        Použít návrh
                      </Button>
                      <Button onClick={() => setSuggestion(null)}>
                        Zahodit
                      </Button>
                    </div>
                  </div>
                )}
                <div className="reply-actions">
                  {live ? (
                    <SendReply
                      key={selected.id}
                      mailId={selected.id}
                      draft={draft}
                      dirty={unsaved[selected.id] !== undefined}
                      onResult={(result) => {
                        setError(result.error ?? "");
                        setNotice(result.notice ?? "");
                      }}
                    />
                  ) : (
                    <Button
                      primary
                      disabled={
                        pending ||
                        !draft.trim() ||
                        approved ||
                        !!repository.error ||
                        repository.readOnly
                      }
                      onClick={approve}
                    >
                      {approved
                        ? "Odpověď schválena (demo)"
                        : "Schválit odpověď (demo)"}
                    </Button>
                  )}
                  <Button
                    disabled={
                      pending || !!repository.error || repository.readOnly
                    }
                    onClick={openQuote}
                  >
                    {existing ? "Otevřít kalkulaci" : "Vytvořit kalkulaci"}{" "}
                    <span aria-hidden="true">↗</span>
                  </Button>
                </div>
                <div className="reply-bottom">
                  <small>
                    {unsaved[selected.id] !== undefined
                      ? "Návrh zatím není uložen."
                      : repository.cloud
                        ? "Uloženo v pracovním prostoru."
                        : "Ukládá se pouze v tomto prohlížeči."}
                  </small>
                  {ai.status?.enabled ? (
                    <Button disabled={ai.pending} onClick={requestSuggestion}>
                      {ai.pending ? "Připravuji návrh…" : "Navrhnout přes AI"}
                    </Button>
                  ) : (
                    <a href="/settings/ai">Připojení AI</a>
                  )}
                </div>
                {(error || ai.error) && (
                  <p className="inbox-feedback error" role="alert">
                    {error || ai.error}
                  </p>
                )}
                {notice && (
                  <p className="inbox-feedback" role="status">
                    {notice}
                  </p>
                )}
              </section>
              <div className="mail-workflow-note">
                <span aria-hidden="true">↗</span>
                <p>
                  {existing
                    ? `Propojeno s kalkulací ${existing.id}.`
                    : "Z poptávky připravíte kalkulaci a po jejím potvrzení zakázku."}{" "}
                  Nabídky, nákup i doručení zůstávají propojené.
                </p>
              </div>
            </>
          ) : (
            <div className="card inbox-empty">
              <Icon index={1} />
              <h2>
                {requested ? "Zpráva není dostupná" : "Schránka je prázdná"}
              </h2>
              <p>
                {requested
                  ? "Zpráva neodpovídá aktuálnímu výběru. Vraťte se na seznam."
                  : "V této ukázkové schránce nejsou žádné zprávy."}
              </p>
              {requested && (
                <Button onClick={() => navigate(undefined, "", false)}>
                  Zobrazit všechny zprávy
                </Button>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
