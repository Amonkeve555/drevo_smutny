import { randomBytes, timingSafeEqual } from "node:crypto";
import { handleMailCommand, type MailDependencies } from "./handler";
import { pkcePair } from "./microsoft";
import { openMailSecret, sealMailSecret } from "./secret";

/**
 * "Sign in with Microsoft" for Outlook / Microsoft 365 mailboxes. The start route remembers a
 * random state and PKCE verifier in a short-lived encrypted httpOnly cookie bound to the company;
 * the callback checks it, exchanges the code on the server and finishes through the ordinary
 * mail command path (owner role, company selection, revision CAS). Tokens never reach the browser.
 */
export const OAUTH_COOKIE = "bh_ms_oauth";
const COOKIE_PATH = "/api/mail/microsoft";
const COOKIE_BINDING = "microsoft-oauth";
const LIFETIME_MS = 10 * 60 * 1000;

/** Result codes shown on /settings/mail (fixed texts, never text from the URL). */
export type OutlookResult =
  | "connected"
  | "read-only"
  | "cancelled"
  | "admin"
  | "admin-ok"
  | "imap"
  | "expired"
  | "owner"
  | "disabled"
  | "error";

const back = (request: Request, result: OutlookResult, clear = false) => {
  const target = new URL("/settings/mail", request.url);
  target.searchParams.set("outlook", result);
  const headers = new Headers({
    Location: target.toString(),
    "Cache-Control": "private, no-store",
  });
  if (clear) headers.append("Set-Cookie", cookie(request, "", 0));
  return new Response(null, { status: 303, headers });
};
const cookie = (request: Request, value: string, maxAge: number) =>
  [
    `${OAUTH_COOKIE}=${value}`,
    `Path=${COOKIE_PATH}`,
    `Max-Age=${maxAge}`,
    "HttpOnly",
    "SameSite=Lax",
    ...(new URL(request.url).protocol === "https:" ? ["Secure"] : []),
  ].join("; ");
const readCookie = (request: Request) =>
  (request.headers.get("cookie") ?? "")
    .split(/;\s*/)
    .find((part) => part.startsWith(`${OAUTH_COOKIE}=`))
    ?.slice(OAUTH_COOKIE.length + 1) ?? "";
export const callbackUrl = (request: Request) =>
  new URL(`${COOKIE_PATH}/callback`, request.url).toString();

export async function startMicrosoftSignIn(
  request: Request,
  deps: MailDependencies,
) {
  const current = await deps.persistence.read();
  const data = current.data;
  if (!data || data.selectionVersion === undefined)
    return back(request, "error");
  if (data.role !== "owner") return back(request, "owner");
  if (!deps.key || !deps.microsoft) return back(request, "disabled");
  const state = randomBytes(24).toString("base64url");
  const { verifier, challenge } = pkcePair();
  const sealed = sealMailSecret(
    deps.key,
    data.tenantId,
    COOKIE_BINDING,
    JSON.stringify({
      state,
      verifier,
      selectionVersion: data.selectionVersion,
      expires: Date.now() + LIFETIME_MS,
    }),
  );
  return new Response(null, {
    status: 303,
    headers: {
      Location: deps.microsoft.authorizeUrl({
        redirectUri: callbackUrl(request),
        state,
        challenge,
      }),
      "Set-Cookie": cookie(request, sealed, LIFETIME_MS / 1000),
      "Cache-Control": "private, no-store",
    },
  });
}

const sameText = (a: string, b: string) =>
  a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

export async function finishMicrosoftSignIn(
  request: Request,
  deps: MailDependencies,
) {
  const url = new URL(request.url);
  // Return from the one-time company approval by a Microsoft 365 administrator.
  if (url.searchParams.get("admin_consent")?.toLowerCase() === "true")
    return back(request, "admin-ok", true);
  const failure = url.searchParams.get("error");
  if (failure) {
    const description = url.searchParams.get("error_description") ?? "";
    // AADSTS65001/90094/90095: the company requires an administrator to approve the app.
    if (/AADSTS(65001|90094|90095)/.test(description))
      return back(request, "admin", true);
    return back(
      request,
      failure === "access_denied" ? "cancelled" : "error",
      true,
    );
  }
  const code = url.searchParams.get("code") ?? "";
  const state = url.searchParams.get("state") ?? "";
  const current = await deps.persistence.read();
  const data = current.data;
  if (!data || data.selectionVersion === undefined)
    return back(request, "error", true);
  if (data.role !== "owner") return back(request, "owner", true);
  if (!deps.key || !deps.microsoft) return back(request, "disabled", true);
  let saved: {
    state: string;
    verifier: string;
    selectionVersion: number;
    expires: number;
  };
  try {
    saved = JSON.parse(
      openMailSecret(
        deps.key,
        data.tenantId,
        COOKIE_BINDING,
        readCookie(request),
      ),
    );
  } catch {
    // Missing, foreign (other company) or tampered cookie.
    return back(request, "expired", true);
  }
  if (
    !code ||
    !sameText(state, saved.state ?? "") ||
    saved.expires < Date.now() ||
    saved.selectionVersion !== data.selectionVersion
  )
    return back(request, "expired", true);
  let grant;
  try {
    grant = await deps.microsoft.exchange({
      code,
      redirectUri: callbackUrl(request),
      verifier: saved.verifier,
    });
  } catch {
    return back(request, "error", true);
  }
  // Finish through the ordinary command path; the grant is passed beside the request.
  const response = await handleMailCommand(
    new Request(new URL("/api/mail", request.url), {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: url.origin,
        host: url.host,
      },
      body: JSON.stringify({
        revision: data.revision,
        command: { kind: "mail-connect-microsoft" },
        scope: {
          tenantId: data.tenantId,
          selectionVersion: data.selectionVersion,
        },
      }),
    }),
    deps,
    [],
    grant,
  );
  const body = (await response.json().catch(() => ({}))) as {
    error?: string;
    canSend?: boolean;
  };
  if (!response.ok || body.error)
    return back(request, body.error?.includes("IMAP") ? "imap" : "error", true);
  return back(request, body.canSend ? "connected" : "read-only", true);
}
