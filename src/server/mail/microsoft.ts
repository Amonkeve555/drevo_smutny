import { createHash, randomBytes } from "node:crypto";
import { MailSetupError } from "./host";

/**
 * Outlook.com and Microsoft 365 no longer accept passwords for IMAP/SMTP. The owner signs in
 * with Microsoft once (OAuth 2.0 authorization code + PKCE, delegated scopes); the server keeps
 * only the refresh token, encrypted like a mailbox password, and turns it into a short-lived
 * access token for each IMAP/SMTP connection (SASL XOAUTH2). The mail itself still travels
 * over the standard protocols.
 */
export const MICROSOFT_IMAP_HOST = "outlook.office365.com";
export const MICROSOFT_SMTP_HOST = "smtp.office365.com";
export const MICROSOFT_SMTP_PORT = 587 as const;
export const MICROSOFT_SCOPES = [
  "offline_access",
  "openid",
  "email",
  "https://outlook.office.com/IMAP.AccessAsUser.All",
  "https://outlook.office.com/SMTP.Send",
].join(" ");
const AUTHORITY = "https://login.microsoftonline.com/common/oauth2/v2.0";

export type MicrosoftConfig = { clientId: string; clientSecret: string };
export function readMicrosoftConfig(
  env: Record<string, string | undefined> = process.env,
): MicrosoftConfig | null {
  const clientId = env.BUSINESS_HUB_MS_CLIENT_ID?.trim();
  const clientSecret = env.BUSINESS_HUB_MS_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) return null;
  if (!/^[0-9a-f-]{36}$/i.test(clientId)) return null;
  return { clientId, clientSecret };
}

/** Stored (encrypted) secret of a Microsoft mailbox: a marker plus the refresh token. */
const SECRET_PREFIX = "ms1:";
export const microsoftSecret = (refreshToken: string) =>
  SECRET_PREFIX + refreshToken;
export const microsoftRefreshToken = (secret: string) =>
  secret.startsWith(SECRET_PREFIX) ? secret.slice(SECRET_PREFIX.length) : null;

export const isMicrosoftHost = (host: string) =>
  host.toLowerCase() === MICROSOFT_IMAP_HOST;

export function pkcePair() {
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  return { verifier, challenge };
}

export type MicrosoftTokens = {
  accessToken: string;
  refreshToken: string | null;
};
export interface MicrosoftAuth {
  authorizeUrl(input: {
    redirectUri: string;
    state: string;
    challenge: string;
  }): string;
  exchange(input: {
    code: string;
    redirectUri: string;
    verifier: string;
  }): Promise<{ accessToken: string; refreshToken: string; address: string }>;
  refresh(refreshToken: string): Promise<MicrosoftTokens>;
  /** Link a Microsoft 365 administrator opens once to approve the app for the company. */
  adminConsentUrl(redirectUri: string): string;
}

/** Reads the signed-in address from the ID token returned by the token endpoint itself. */
export function idTokenAddress(idToken: unknown) {
  if (typeof idToken !== "string") return null;
  try {
    const payload = JSON.parse(
      Buffer.from(idToken.split(".")[1] ?? "", "base64url").toString("utf8"),
    ) as { email?: unknown; preferred_username?: unknown };
    const address = [payload.email, payload.preferred_username].find(
      (value): value is string =>
        typeof value === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value),
    );
    return address?.toLowerCase() ?? null;
  } catch {
    return null;
  }
}

export class MicrosoftOAuth implements MicrosoftAuth {
  constructor(
    private config: MicrosoftConfig,
    private fetchImpl: typeof fetch = fetch,
  ) {}
  authorizeUrl(input: {
    redirectUri: string;
    state: string;
    challenge: string;
  }) {
    const url = new URL(`${AUTHORITY}/authorize`);
    url.search = new URLSearchParams({
      client_id: this.config.clientId,
      response_type: "code",
      redirect_uri: input.redirectUri,
      response_mode: "query",
      scope: MICROSOFT_SCOPES,
      state: input.state,
      code_challenge: input.challenge,
      code_challenge_method: "S256",
      prompt: "select_account",
    }).toString();
    return url.toString();
  }
  adminConsentUrl(redirectUri: string) {
    const url = new URL(
      "https://login.microsoftonline.com/organizations/v2.0/adminconsent",
    );
    url.search = new URLSearchParams({
      client_id: this.config.clientId,
      scope: MICROSOFT_SCOPES.split(" ")
        .filter((scope) => scope.startsWith("https://"))
        .join(" "),
      redirect_uri: redirectUri,
    }).toString();
    return url.toString();
  }
  private async token(params: Record<string, string>) {
    let response: Response;
    try {
      response = await this.fetchImpl(`${AUTHORITY}/token`, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          client_id: this.config.clientId,
          client_secret: this.config.clientSecret,
          scope: MICROSOFT_SCOPES,
          ...params,
        }),
        signal: AbortSignal.timeout(15000),
      });
    } catch {
      throw new MailSetupError("Microsoft neodpovídá. Zkuste to později.");
    }
    const body = (await response.json().catch(() => ({}))) as Record<
      string,
      unknown
    >;
    if (!response.ok || typeof body.access_token !== "string") {
      // Never echo Microsoft's error text: it may contain identifiers.
      if (body.error === "invalid_grant")
        throw new MailSetupError(
          "Přihlášení k Microsoftu vypršelo nebo bylo zrušeno. Připojte schránku znovu v Nastavení → E-mail.",
        );
      throw new MailSetupError(
        "Microsoft přihlášení odmítl. Zkontrolujte nastavení aplikace v Azure.",
      );
    }
    return body;
  }
  async exchange(input: {
    code: string;
    redirectUri: string;
    verifier: string;
  }) {
    const body = await this.token({
      grant_type: "authorization_code",
      code: input.code,
      redirect_uri: input.redirectUri,
      code_verifier: input.verifier,
    });
    const address = idTokenAddress(body.id_token);
    if (!address)
      throw new MailSetupError(
        "Microsoft nevrátil e-mailovou adresu účtu. Zkuste to znovu.",
      );
    if (typeof body.refresh_token !== "string")
      throw new MailSetupError(
        "Microsoft nepovolil trvalý přístup. Při přihlášení potvrďte všechna oprávnění.",
      );
    return {
      accessToken: body.access_token as string,
      refreshToken: body.refresh_token,
      address,
    };
  }
  async refresh(refreshToken: string) {
    const body = await this.token({
      grant_type: "refresh_token",
      refresh_token: refreshToken,
    });
    return {
      accessToken: body.access_token as string,
      refreshToken:
        typeof body.refresh_token === "string" ? body.refresh_token : null,
    };
  }
}
