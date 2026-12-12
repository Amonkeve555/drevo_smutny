"use client";
import { useState } from "react";
import { Card, Button } from "@/components/ui";
import { useAiConnection } from "./client";
export function AiSettings() {
  const ai = useAiConnection();
  const [answer, setAnswer] = useState("");
  const [label, help] = ai.status?.enabled
    ? [
        "Připraveno pro místní ukázku",
        "Připojení je aktivní. Používá výchozí fiktivní data, nikoli obsah vašich úprav.",
      ]
    : [
        "Živé připojení je vypnuté",
        "Asistent zatím odpovídá pomocí ukázkových pravidel. Připojení aktivuje správce na serveru.",
      ];
  return (
    <section className="ai-settings">
      <Card>
        <span className="connection-state">
          {ai.status
            ? label
            : ai.error
              ? "Stav připojení není dostupný"
              : "Ověřuji stav připojení…"}
        </span>
        <h2>{ai.status?.provider ?? "OpenRouter"} · AI asistent</h2>
        <p>{help}</p>
        <p>
          Podporujeme OpenRouter a služby s kompatibilním rozhraním pro chat.
          Přístupové údaje zůstávají na serveru; v aplikaci se nezadávají ani
          nezobrazují.
        </p>
        <ul>
          <li>AI navrhuje texty ke kontrole, nic neschvaluje ani neposílá.</li>
          <li>
            Používejte pouze fiktivní údaje. Webové vyhledávání není připojeno.
          </li>
          <li>
            Veřejné nasazení živé AI zůstává uzamčené do dokončení přihlášení a
            zabezpečení firemních dat.
          </li>
        </ul>
        <Button
          primary
          disabled={!ai.status?.enabled || ai.pending}
          onClick={() =>
            void ai
              .request({
                task: "chat",
                question: "Shrň výchozí fiktivní ukázku ve dvou větách.",
              })
              .then((answer) => {
                if (answer) setAnswer(answer);
              })
          }
        >
          {ai.pending ? "Ověřuji připojení…" : "Ověřit připojení na ukázce"}
        </Button>
        {ai.error && (
          <p className="inbox-feedback error" role="alert">
            {ai.error}
          </p>
        )}
        {answer && (
          <div className="ai-test-response" role="status">
            {answer}
          </div>
        )}
      </Card>
      <a className="button" href="/prototype?view=settings">
        ← Ostatní integrace
      </a>
    </section>
  );
}
