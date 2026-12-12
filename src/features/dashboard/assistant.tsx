import { useEffect, useRef, useState, type FormEvent } from "react";
import { useAiConnection } from "@/features/ai/client";
import { useDemoRepository } from "@/demo/repository";
import type { DemoState } from "@/demo/schema";
import { destinationForTab } from "@/domain/dashboard";
import { Button } from "@/components/ui";
import { answerDemoQuestion, chatPrompts } from "./assistant-rules";
export function Assistant({
  state,
  onError,
  onClose,
}: {
  state: DemoState;
  onError: (error: string | null) => void;
  onClose: () => void;
}) {
  const repository = useDemoRepository();
  const [draft, setDraft] = useState("");
  const [apiMode, setApiMode] = useState(false),
    [saveError, setSaveError] = useState("");
  const ai = useAiConnection();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null),
    scrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const dialog = dialogRef.current!;
    const desktop = window.matchMedia("(min-width: 1200px)");
    const previousOverflow = document.documentElement.style.overflow;
    const updateLayout = () => {
      if (dialog.open) dialog.close();
      if (desktop.matches) dialog.show();
      else dialog.showModal();
      dialog.setAttribute("aria-modal", String(!desktop.matches));
      document.documentElement.style.overflow = desktop.matches
        ? previousOverflow
        : "hidden";
      inputRef.current?.focus();
    };
    updateLayout();
    desktop.addEventListener("change", updateLayout);
    return () => {
      desktop.removeEventListener("change", updateLayout);
      dialog.close();
      document.documentElement.style.overflow = previousOverflow;
    };
  }, []);
  useEffect(() => {
    scrollRef.current?.scrollTo(0, scrollRef.current.scrollHeight);
  }, [state.chat.length]);
  const persist = async (command: (current: DemoState) => DemoState) => {
    const saved = await repository.update(command);
    const error = saved.error
      ? "Změny se nepodařilo uložit. " + saved.error
      : null;
    setSaveError(error ?? "");
    onError(error);
    return saved;
  };
  const ask = async (question: string) => {
    if (!question.trim() || ai.pending) return;
    if (apiMode && ai.status?.enabled) {
      const answer = await ai.request({
        task: "chat",
        question: question.trim(),
      });
      if (!answer) return;
      const saved = await persist((current) => ({
        ...current,
        chat: [
          ...current.chat,
          { q: question.trim(), a: answer, tab: 0, source: "api" },
        ],
      }));
      if (saved.error) return;
    } else {
      const saved = await persist((current) => ({
        ...current,
        chat: [...current.chat, answerDemoQuestion(question.trim(), current)],
      }));
      if (saved.error) return;
    }
    setDraft("");
    inputRef.current?.focus();
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    ask(draft);
  };
  return (
    <dialog
      ref={dialogRef}
      id="chatPanel"
      aria-labelledby="assistant-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (
          event.target !== event.currentTarget ||
          !event.currentTarget.matches(":modal")
        )
          return;
        const rect = event.currentTarget.getBoundingClientRect();
        if (
          event.clientX < rect.left ||
          event.clientX > rect.right ||
          event.clientY < rect.top ||
          event.clientY > rect.bottom
        )
          onClose();
      }}
      onKeyDown={(event) => {
        const modal = event.currentTarget.matches(":modal");
        if (event.key === "Escape" && !modal) {
          event.preventDefault();
          onClose();
        }
        if (event.key === "Tab" && modal) {
          const controls = Array.from(
            event.currentTarget.querySelectorAll<HTMLElement>(
              "button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex='0']",
            ),
          ).filter((element) => element.getClientRects().length > 0);
          const first = controls[0],
            last = controls[controls.length - 1];
          if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last?.focus();
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first?.focus();
          }
        }
      }}
    >
      <div className="chat-head">
        <div>
          <div className="assistant-title">
            <span className="assistant-mark" aria-hidden="true">
              ✦
            </span>
            <div>
              <h2 id="assistant-title">AI asistent</h2>
              <small>Váš přehled o firmě · demo</small>
            </div>
          </div>
        </div>
        <Button aria-label="Zavřít asistenta" onClick={onClose}>
          ×
        </Button>
      </div>
      <div className="chat-scroll" ref={scrollRef}>
        <div className="chat-intro">
          <span className="assistant-orbit" aria-hidden="true">
            ✦
          </span>
          <h2>Jak vám mohu pomoci?</h2>
          <p>Ptejte se na e-maily, zakázky, sklad, nákup nebo rozvozy.</p>
        </div>
        <div className="chat-prompts">
          {chatPrompts.map((prompt) => (
            <Button
              key={prompt}
              disabled={ai.pending}
              onClick={() => void ask(prompt)}
            >
              {prompt}
            </Button>
          ))}
        </div>
        <div role="log" aria-live="polite" aria-relevant="additions">
          {state.chat.map((message, i) => (
            <div key={i}>
              <div className="chat-user">{message.q}</div>
              <div className="chat-answer">
                <small>
                  {message.source === "api"
                    ? "✦ Asistent · API / fiktivní ukázka"
                    : "✦ Asistent · simulace"}
                </small>
                <p>{message.a}</p>
                <a className="button" href={destinationForTab(message.tab)}>
                  Zobrazit data
                </a>
              </div>
            </div>
          ))}
        </div>
      </div>
      <form className="chat-compose" onSubmit={submit}>
        {ai.status?.enabled && (
          <Button
            className="ai-mode-toggle"
            disabled={ai.pending}
            aria-pressed={apiMode}
            onClick={() => setApiMode(!apiMode)}
          >
            {apiMode
              ? "API · výchozí fiktivní data"
              : "Ukázková pravidla · přepnout na API"}
          </Button>
        )}
        {(ai.error || saveError) && (
          <p className="inbox-feedback error" role="alert">
            {ai.error || saveError}
          </p>
        )}
        {ai.pending && <p role="status">Připravuji odpověď…</p>}
        <div className="chat-inputrow">
          <input
            ref={inputRef}
            aria-label="Zpráva asistentovi"
            placeholder="Napište dotaz…"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
          />
          <button
            className="primary"
            aria-label="Odeslat dotaz"
            type="submit"
            disabled={ai.pending}
          >
            ↑
          </button>
        </div>
        <small>
          {apiMode && ai.status?.enabled
            ? "API používá výchozí fiktivní ukázku · bez webu a externích akcí"
            : "Ukázková pravidla · bez živé AI a webového vyhledávání"}
        </small>
        <div className="assistant-connection">
          <Button
            onClick={() =>
              void persist((current) => ({ ...current, chat: [] }))
            }
          >
            Vymazat chat
          </Button>
          <a href="/settings/ai">Připojení AI</a>
        </div>
      </form>
    </dialog>
  );
}
