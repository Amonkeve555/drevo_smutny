"use client";
import { useRef, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui";
import { useDemoRepository } from "@/demo/repository";
import { Today } from "./today";
import { Pipeline } from "./pipeline";
import { Inbox } from "@/features/inbox/inbox";
import { AiSettings } from "@/features/ai/settings";
import { Assistant } from "./assistant";
export function Workspace({
  section = "overview",
}: {
  section?: "overview" | "inbox" | "ai-settings";
}) {
  const repository = useDemoRepository();
  const params = useSearchParams(),
    router = useRouter();
  const pipeline = params.get("view") === "pipeline";
  const rawStage = params.get("stage") ?? "all";
  const stage = /^[0-6]$/.test(rawStage) ? rawStage : "all";
  const [chatOpen, setChatOpen] = useState(false),
    [saveError, setSaveError] = useState<string | null>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const openChat = () => {
    previousFocus.current = document.activeElement as HTMLElement;
    setChatOpen(true);
  };
  const closeChat = () => {
    (document.getElementById("chatPanel") as HTMLDialogElement | null)?.close();
    setChatOpen(false);
    previousFocus.current?.focus();
  };
  const onPipeline = (stage = "all") =>
    router.push(`/?view=pipeline${stage === "all" ? "" : `&stage=${stage}`}`, {
      scroll: false,
    });
  return (
    <div className={`workspace-root${chatOpen ? " chat-open" : ""}`}>
      <div className="workspace-background">
        <AppShell
          section={section}
          chatOpen={chatOpen}
          onChatToggle={() => (chatOpen ? closeChat() : openChat())}
        >
          {repository.cloud && (
            <div className="cloud-session">
              <small>Soukromá ukázková firma · cloudové ukládání</small>
              <form action="/api/auth" method="post">
                <input type="hidden" name="action" value="logout" />
                <button type="submit">Odhlásit se</button>
              </form>
            </div>
          )}
          <div id="notice" role="status">
            {(repository.error || saveError || params.has("authError")) && (
              <div className="notice">
                {saveError ||
                  repository.error ||
                  "Odhlášení se nepodařilo. Zkuste to znovu."}
              </div>
            )}
          </div>
          <div
            id="view"
            tabIndex={-1}
            className="motion"
            key={
              section === "overview"
                ? pipeline
                  ? "pipeline"
                  : "today"
                : section
            }
          >
            {!repository.ready && repository.cloud ? (
              <div className="card" role="status">
                {repository.error
                  ? "Cloudová data nejsou dostupná. Obnovte stránku."
                  : "Načítání pracovního prostoru…"}
              </div>
            ) : section === "inbox" ? (
              <Inbox />
            ) : section === "ai-settings" ? (
              <AiSettings />
            ) : (
              <>
                <div className="overview-switch">
                  <Button
                    primary={!pipeline}
                    aria-pressed={!pipeline}
                    onClick={() => router.push("/", { scroll: false })}
                  >
                    Dnes
                  </Button>
                  <Button
                    primary={pipeline}
                    aria-pressed={pipeline}
                    onClick={() => onPipeline()}
                  >
                    Průběh zakázek
                  </Button>
                </div>
                {pipeline ? (
                  <Pipeline
                    state={repository.state}
                    stage={stage}
                    onStage={onPipeline}
                  />
                ) : (
                  <Today state={repository.state} onPipeline={onPipeline} />
                )}
              </>
            )}
          </div>
        </AppShell>
      </div>
      {chatOpen && (
        <Assistant
          state={repository.state}
          onError={setSaveError}
          onClose={closeChat}
        />
      )}
    </div>
  );
}
