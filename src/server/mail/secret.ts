import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/**
 * Mailbox passwords are encrypted on the server with AES-256-GCM before they reach the
 * database. The key lives only in the server environment (BUSINESS_HUB_MAIL_SECRET_KEY,
 * 32 random bytes as base64). The ciphertext is bound to the company and mailbox, so a row
 * copied to another company or mailbox cannot be decrypted.
 */
export function readMailKey(
  env: Record<string, string | undefined> = process.env,
): Buffer | null {
  const raw = env.BUSINESS_HUB_MAIL_SECRET_KEY?.trim();
  if (!raw) return null;
  const key = Buffer.from(raw, "base64");
  return key.length === 32 ? key : null;
}

const binding = (tenantId: string, mailboxId: string) =>
  Buffer.from(`business-hub-mail:${tenantId}:${mailboxId}`, "utf8");

export function sealMailSecret(
  key: Buffer,
  tenantId: string,
  mailboxId: string,
  secret: string,
) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(binding(tenantId, mailboxId));
  const body = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
  return [
    "v1",
    iv.toString("base64url"),
    cipher.getAuthTag().toString("base64url"),
    body.toString("base64url"),
  ].join(".");
}

export function openMailSecret(
  key: Buffer,
  tenantId: string,
  mailboxId: string,
  sealed: string,
) {
  const [version, iv, tag, body] = sealed.split(".");
  if (version !== "v1" || !iv || !tag || !body)
    throw new Error("Unsupported mailbox secret");
  const decipher = createDecipheriv(
    "aes-256-gcm",
    key,
    Buffer.from(iv, "base64url"),
  );
  decipher.setAAD(binding(tenantId, mailboxId));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([
    decipher.update(Buffer.from(body, "base64url")),
    decipher.final(),
  ]).toString("utf8");
}
