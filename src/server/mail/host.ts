import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

/**
 * Users type their own mail server name, so the server must not become a way to reach
 * internal networks. Only public DNS names are accepted; every resolved address must be a
 * public unicast address, and the connection then goes to that checked address (with the
 * original name for TLS verification) so the name cannot be re-resolved elsewhere.
 */
export const mailHostPattern =
  /^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

export function normalizeMailHost(value: string) {
  const host = value.trim().toLowerCase().replace(/\.$/, "");
  if (!mailHostPattern.test(host) || isIP(host)) return null;
  if (/(^|\.)(localhost|local|internal|lan|home|arpa)$/.test(host)) return null;
  return host;
}

export function publicAddress(address: string) {
  if (isIP(address) === 4) {
    const [a, b] = address.split(".").map(Number);
    return !(
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 192 && b === 0) ||
      (a === 198 && (b === 18 || b === 19)) ||
      a >= 224
    );
  }
  if (isIP(address) === 6) {
    const v6 = address.toLowerCase();
    if (v6.startsWith("::ffff:")) return publicAddress(v6.slice(7));
    return !(
      v6 === "::" ||
      v6 === "::1" ||
      /^f[cd]/.test(v6) ||
      /^fe[89ab]/.test(v6) ||
      v6.startsWith("ff") ||
      v6.startsWith("64:ff9b:") ||
      v6.startsWith("2001:db8:")
    );
  }
  return false;
}

export type MailHostResolver = (
  host: string,
) => Promise<{ address: string; family: number }[]>;
const systemResolver: MailHostResolver = (host) =>
  lookup(host, { all: true, verbatim: true });

export async function resolvePublicMailHost(
  host: string,
  resolve: MailHostResolver = systemResolver,
) {
  const name = normalizeMailHost(host);
  if (!name) throw new MailSetupError("Neplatný název serveru.");
  let addresses: { address: string }[];
  try {
    addresses = await resolve(name);
  } catch {
    throw new MailSetupError("Server se nepodařilo najít. Zkontrolujte název.");
  }
  if (!addresses.length || !addresses.every((a) => publicAddress(a.address)))
    throw new MailSetupError("Tento server není dostupný z internetu.");
  return { host: name, address: addresses[0].address };
}

/** Errors whose Czech message is safe to show the user. */
export class MailSetupError extends Error {}
