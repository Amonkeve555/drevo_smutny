import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { createDemoState, type DemoState } from "../../src/demo/schema";
import { handleMailCommand } from "../../src/server/mail/handler";
import {
  idTokenAddress,
  MicrosoftOAuth,
  microsoftRefreshToken,
  readMicrosoftConfig,
} from "../../src/server/mail/microsoft";
import {
  finishMicrosoftSignIn,
  startMicrosoftSignIn,
} from "../../src/server/mail/microsoft-flow";
import { openMailSecret } from "../../src/server/mail/secret";

const T1 = "00000000-0000-4000-8000-0000000000a1";
const CLIENT = "11111111-2222-4333-8444-555555555555";
const idToken = (claims: object) =>
  `x.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.y`;

test("Microsoft config, ID token address and authorize URL", () => {
  assert.equal(readMicrosoftConfig({}), null);
  assert.equal(
    readMicrosoftConfig({
      BUSINESS_HUB_MS_CLIENT_ID: "not-a-guid",
      BUSINESS_HUB_MS_CLIENT_SECRET: "s",
    }),
    null,
  );
  assert.equal(
    idTokenAddress(idToken({ preferred_username: "Jana@Firma.cz" })),
    "jana@firma.cz",
  );
  assert.equal(idTokenAddress(idToken({ preferred_username: "jana" })), null);
  assert.equal(idTokenAddress("garbage"), null);
  const auth = new MicrosoftOAuth({ clientId: CLIENT, clientSecret: "s" });
  const url = new URL(
    auth.authorizeUrl({
      redirectUri: "https://app.example/api/mail/microsoft/callback",
      state: "st",
      challenge: "ch",
    }),
  );
  assert.equal(url.host, "login.microsoftonline.com");
  assert.equal(url.searchParams.get("code_challenge_method"), "S256");
  assert.match(url.searchParams.get("scope")!, /IMAP\.AccessAsUser\.All/);
  assert.match(url.searchParams.get("scope")!, /offline_access/);
  assert.ok(!url.toString().includes("s&") && !url.search.includes("secret"));
  assert.match(
    auth.adminConsentUrl("https://app.example/cb"),
    /organizations\/v2\.0\/adminconsent\?client_id=/,
  );
});

test("token errors never echo Microsoft's text; expired grant asks to reconnect", async () => {
  const calls: URLSearchParams[] = [];
  const reply = (status: number, body: object) =>
    (async (_url: unknown, init?: { body?: unknown }) => {
      calls.push(init?.body as URLSearchParams);
      return new Response(JSON.stringify(body), { status });
    }) as typeof fetch;
  let auth = new MicrosoftOAuth(
    { clientId: CLIENT, clientSecret: "tajne" },
    reply(400, { error: "invalid_grant", error_description: "AADSTS70000 x" }),
  );
  await assert.rejects(auth.refresh("rt"), /Připojte schránku znovu/);
  assert.equal(calls[0].get("grant_type"), "refresh_token");
  assert.equal(calls[0].get("client_secret"), "tajne");
  auth = new MicrosoftOAuth(
    { clientId: CLIENT, clientSecret: "tajne" },
    reply(200, {
      access_token: "at",
      refresh_token: "rt2",
      id_token: idToken({ email: "jana@firma.cz" }),
    }),
  );
  assert.deepEqual(
    await auth.exchange({ code: "c", redirectUri: "r", verifier: "v" }),
    { accessToken: "at", refreshToken: "rt2", address: "jana@firma.cz" },
  );
  assert.equal(calls[1].get("code_verifier"), "v");
});

test("sign in with Microsoft: state cookie, owner only, read-only fallback, token rotation", async () => {
  const key = randomBytes(32);
  let state: DemoState = createDemoState();
  let revision = 3;
  let role: "owner" | "operator" | "viewer" = "owner";
  let smtpWorks = false;
  let refreshCalls = 0;
  const stored = new Map<
    string,
    {
      secret: string;
      imapHost: string;
      smtpHost: string | null;
      smtpPort: number | null;
      username: string;
    }
  >();
  const verified: unknown[] = [];
  const deps = {
    key,
    persistence: {
      read: async () => ({
        status: 200,
        data: { tenantId: T1, selectionVersion: 2, role, revision, state },
      }),
      save: async (r: number, next: DemoState) => {
        if (r !== revision) return { revision: null, error: false };
        state = next;
        revision++;
        return { revision, error: false, state };
      },
    },
    credentials: {
      save: async (_s: unknown, id: string, settings: never) => {
        stored.set(id, settings);
      },
      read: async () =>
        [...stored].map(([mailboxId, s]) => ({
          mailboxId,
          imapPort: 993,
          ...s,
        })),
      status: async () => [],
      recordSync: async () => {},
      remove: async () => {},
      updateSecret: async (
        _s: unknown,
        id: string,
        previous: string,
        secret: string,
      ) => {
        const current = stored.get(id)!;
        if (current.secret === previous) stored.set(id, { ...current, secret });
      },
      beginSend: async () => ({ status: "new", id: 1 }),
      completeSend: async () => {},
      resolveSend: async () => ({}),
      listSends: async () => [],
    },
    reader: {
      verify: async (settings: { accessToken?: string; imapHost: string }) => {
        verified.push(settings);
        if (
          settings.accessToken !== "access-1" &&
          settings.accessToken !== "access-2"
        )
          throw Object.assign(new Error("x"), { authenticationFailed: true });
      },
      fetchRecent: async (settings: { accessToken?: string }) => {
        assert.equal(settings.accessToken, "access-2");
        return [];
      },
      appendSent: async () => false,
      moveToTrash: async () => "moved" as const,
      moveConversationToTrash: async () => ({ moved: 0, missing: 0 }),
      listAttachments: async () => [],
      downloadAttachment: async () => null,
    },
    sender: {
      verify: async () => {
        if (!smtpWorks)
          throw new Error("535 SmtpClientAuthentication is disabled");
      },
      send: async () => ({ messageId: "<m>", raw: Buffer.from("") }),
    },
    microsoft: {
      authorizeUrl: (input: { state: string; challenge: string }) =>
        `https://login.microsoftonline.com/authorize?state=${input.state}&c=${input.challenge}`,
      exchange: async (input: { code: string; verifier: string }) => {
        assert.ok(input.verifier.length >= 43);
        return {
          accessToken: input.code === "bad-imap" ? "nope" : "access-1",
          refreshToken: "refresh-1",
          address: "jana@firma.cz",
        };
      },
      refresh: async (token: string) => {
        refreshCalls++;
        assert.equal(token, refreshCalls === 1 ? "refresh-1" : "refresh-2");
        return { accessToken: "access-2", refreshToken: "refresh-2" };
      },
      adminConsentUrl: () => "https://login.microsoftonline.com/admin",
    },
  } as unknown as Parameters<typeof startMicrosoftSignIn>[1];
  const base = "https://app.example/api/mail/microsoft";
  const start = async () => {
    const response = await startMicrosoftSignIn(
      new Request(`${base}/start`),
      deps,
    );
    const location = new URL(response.headers.get("location")!);
    const cookie = response.headers.get("set-cookie") ?? "";
    return { response, location, cookie: cookie.split(";")[0] };
  };
  const finish = (query: string, cookie = "") =>
    finishMicrosoftSignIn(
      new Request(`${base}/callback?${query}`, { headers: { cookie } }),
      deps,
    );
  const result = (response: Response) =>
    new URL(response.headers.get("location")!).searchParams.get("outlook");

  // Only the owner starts; others go back with a fixed code.
  role = "operator";
  assert.equal(result((await start()).response), "owner");
  role = "owner";
  const first = await start();
  assert.equal(first.location.host, "login.microsoftonline.com");
  assert.match(
    first.response.headers.get("set-cookie")!,
    /HttpOnly; SameSite=Lax; Secure/,
  );
  const stateParam = first.location.searchParams.get("state")!;
  // Wrong state, missing cookie or a cookie from another company: nothing happens.
  assert.equal(
    result(await finish(`code=c&state=other`, first.cookie)),
    "expired",
  );
  assert.equal(result(await finish(`code=c&state=${stateParam}`)), "expired");
  assert.equal(stored.size, 0);
  // Microsoft errors map to fixed codes; the company admin case is recognised.
  assert.equal(
    result(
      await finish(
        "error=consent_required&error_description=AADSTS65001%3A+admin",
        first.cookie,
      ),
    ),
    "admin",
  );
  assert.equal(
    result(await finish("error=access_denied", first.cookie)),
    "cancelled",
  );
  assert.equal(result(await finish("admin_consent=True")), "admin-ok");
  // IMAP refused by the company: no mailbox.
  assert.equal(
    result(await finish(`code=bad-imap&state=${stateParam}`, first.cookie)),
    "imap",
  );
  assert.equal(stored.size, 0);
  // SMTP switched off: connected read-only.
  const done = await finish(`code=c&state=${stateParam}`, first.cookie);
  assert.equal(result(done), "read-only");
  assert.match(done.headers.get("set-cookie")!, /Max-Age=0/);
  const box = state.mailboxes!.find((b) => b.address === "jana@firma.cz")!;
  assert.equal(box.provider, "Outlook");
  const saved = stored.get(box.id)!;
  assert.equal(saved.imapHost, "outlook.office365.com");
  assert.equal(saved.smtpHost, null);
  assert.equal(saved.username, "jana@firma.cz");
  assert.ok(!saved.secret.includes("refresh-1"), "sealed");
  assert.equal(
    microsoftRefreshToken(openMailSecret(key, T1, box.id, saved.secret)),
    "refresh-1",
  );
  // The browser cannot finish a Microsoft connect by itself.
  const direct = await handleMailCommand(
    new Request("https://app.example/api/mail", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "https://app.example",
        host: "app.example",
      },
      body: JSON.stringify({
        revision,
        command: { kind: "mail-connect-microsoft" },
        scope: { tenantId: T1, selectionVersion: 2 },
      }),
    }),
    deps,
  );
  assert.equal(direct.status, 400);
  // Sync uses a fresh access token and saves the rotated refresh token.
  const sync = await handleMailCommand(
    new Request("https://app.example/api/mail", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "https://app.example",
        host: "app.example",
      },
      body: JSON.stringify({
        revision,
        command: { kind: "mail-sync" },
        scope: { tenantId: T1, selectionVersion: 2 },
      }),
    }),
    deps,
  );
  assert.equal(sync.status, 200, JSON.stringify(await sync.clone().json()));
  assert.equal(
    microsoftRefreshToken(
      openMailSecret(key, T1, box.id, stored.get(box.id)!.secret),
    ),
    "refresh-2",
  );
  // Reconnecting with SMTP allowed reuses the same mailbox and enables sending.
  smtpWorks = true;
  const again = await start();
  const reconnected = await finish(
    `code=c&state=${again.location.searchParams.get("state")}`,
    again.cookie,
  );
  assert.equal(result(reconnected), "connected");
  assert.equal(
    state.mailboxes!.filter((b) => b.address === "jana@firma.cz").length,
    1,
  );
  assert.equal(stored.get(box.id)!.smtpHost, "smtp.office365.com");
  assert.ok(verified.length >= 3);
});
