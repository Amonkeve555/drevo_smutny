import { test } from "node:test";
import assert from "node:assert/strict";
import {
  readAiConfig,
  isLocalAiRequest,
  aiStatus,
  providerPayload,
  callAiProvider,
} from "../../src/server/ai/provider";
import { handleAi } from "../../src/server/ai/handler";
const config = readAiConfig({
  NODE_ENV: "development",
  BUSINESS_HUB_AI_DEMO_ENABLED: "true",
  BUSINESS_HUB_AI_API_KEY: "test-secret",
  BUSINESS_HUB_AI_MODEL: "test-model",
});
const request = (body: unknown, origin = "http://127.0.0.1:3000") =>
  new Request("http://127.0.0.1:3000/api/ai", {
    method: "POST",
    headers: { origin, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
test("AI is off by default, hard-disabled in production, and status never returns secrets", () => {
  assert.equal(readAiConfig({ NODE_ENV: "development" }).enabled, false);
  assert.equal(
    readAiConfig({
      NODE_ENV: "production",
      BUSINESS_HUB_AI_DEMO_ENABLED: "true",
      BUSINESS_HUB_AI_API_KEY: "x",
      BUSINESS_HUB_AI_MODEL: "x",
    }).enabled,
    false,
  );
  assert.equal(JSON.stringify(aiStatus(config)).includes("test-secret"), false);
  assert.equal(
    readAiConfig({
      NODE_ENV: "development",
      BUSINESS_HUB_AI_PROVIDER: "compatible",
      BUSINESS_HUB_AI_BASE_URL: "http://unsafe",
    }).configured,
    false,
  );
});
test("provider adapter sends server-owned configuration and only bounded fixture context", async () => {
  const answer = await callAiProvider(
    { task: "reply", mailId: "demo-mail-1" },
    config,
    async (url, init) => {
      assert.equal(url, "https://openrouter.ai/api/v1/chat/completions");
      assert.equal(
        (init!.headers as Record<string, string>).Authorization,
        "Bearer test-secret",
      );
      const payload = JSON.parse(init!.body as string);
      assert.equal(payload.model, "test-model");
      assert.equal(payload.max_tokens, 600);
      assert.match(payload.messages[1].content, /Poptávka – terasová prkna/);
      assert.equal("tools" in payload, false);
      return Response.json({
        choices: [{ message: { content: "Fiktivní návrh odpovědi." } }],
      });
    },
  );
  assert.equal(answer, "Fiktivní návrh odpovědi.");
  assert.equal(
    "key" in
      providerPayload({ task: "chat", question: "Shrň ukázku." }, config),
    false,
  );
});
test("disabled, foreign-origin, invalid, oversized and rate-limited requests never reach provider", async () => {
  const never: typeof fetch = async () => {
    throw new Error("must not fetch");
  };
  assert.equal(
    (
      await handleAi(
        request({ task: "chat", question: "x" }),
        { ...config, enabled: false },
        never,
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await handleAi(
        request({ task: "chat", question: "x" }, "https://external.test"),
        config,
        never,
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await handleAi(
        request({ task: "reply", mailId: "private-mail", messages: [] }),
        config,
        never,
      )
    ).status,
    400,
  );
  assert.equal(
    (
      await handleAi(
        request({ task: "chat", question: "x".repeat(9000) }),
        config,
        never,
      )
    ).status,
    413,
  );
  assert.equal(
    (
      await handleAi(
        request({ task: "chat", question: "x" }),
        config,
        never,
        () => false,
      )
    ).status,
    429,
  );
});
test("timeouts, provider failures and malformed content return safe errors without exposing credentials", async () => {
  for (const fake of [
    async () => new Response("test-secret", { status: 401 }),
    async () => Response.json({ choices: [] }),
    async () => {
      throw new Error("test-secret");
    },
  ]) {
    const result = await handleAi(
      request({ task: "chat", question: "test" }),
      config,
      fake as typeof fetch,
      () => true,
    );
    assert.equal(result.status, 502);
    assert.equal((await result.text()).includes("test-secret"), false);
  }
});

test("local origin checks tolerate Next.js canonical URLs without accepting foreign hosts", () => {
  const req = (host: string, origin: string) =>
    new Request("http://localhost:3000/api/ai", { headers: { host, origin } });
  assert.equal(
    isLocalAiRequest(req("127.0.0.1:3000", "http://127.0.0.1:3000")),
    true,
  );
  assert.equal(
    isLocalAiRequest(req("127.0.0.1:3000", "https://external.test")),
    false,
  );
  assert.equal(
    isLocalAiRequest(req("external.test:3000", "http://external.test:3000")),
    false,
  );
  assert.equal(
    isLocalAiRequest(req("127.0.0.1:4000", "http://127.0.0.1:4000")),
    false,
  );
});
