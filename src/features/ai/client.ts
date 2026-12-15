"use client";
import { useEffect, useRef, useState } from "react";
export interface AiStatus {
  enabled: boolean;
  provider: string;
  configured: boolean;
  reason: string;
  mode?: "local" | "hosted";
}
export type AiRequest =
  { task: "chat"; question: string } | { task: "reply"; mailId: string };
export function useAiConnection() {
  const [status, setStatus] = useState<AiStatus | null>(null),
    [pending, setPending] = useState(false),
    [error, setError] = useState("");
  const controller = useRef<AbortController | null>(null);
  useEffect(() => {
    const abort = new AbortController();
    fetch("/api/ai", { signal: abort.signal })
      .then((response) => response.json())
      .then(setStatus)
      .catch(() => {
        if (!abort.signal.aborted)
          setError("Stav připojení AI se nepodařilo načíst.");
      });
    return () => {
      abort.abort();
      controller.current?.abort();
    };
  }, []);
  const request = async (payload: AiRequest): Promise<string | null> => {
    if (controller.current) return null;
    const abort = new AbortController();
    controller.current = abort;
    setPending(true);
    setError("");
    try {
      const response = await fetch("/api/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: abort.signal,
      });
      const data = await response.json();
      if (!response.ok || typeof data.answer !== "string")
        throw new Error(
          typeof data.error === "string"
            ? data.error
            : "AI není dostupná. Zkuste to později.",
        );
      return data.answer;
    } catch (reason) {
      if (!abort.signal.aborted)
        setError(
          reason instanceof Error ? reason.message : "AI není dostupná.",
        );
      return null;
    } finally {
      controller.current = null;
      setPending(false);
    }
  };
  return { status, pending, error, request };
}
