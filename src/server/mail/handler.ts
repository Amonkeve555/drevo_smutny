import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { WorkspaceScope } from "@/domain/workspace-access";
import {
  connectMailbox,
  disconnectMailbox,
  mailCommandSchema,
  mergeFetchedMail,
  providerLabel,
  type MailCommand,
} from "@/domain/mail-sync";
import {
  handleDemoCommand,
  type DemoCommandPersistence,
  type DemoCommandSnapshot,
} from "@/server/demo/command-handler";
import { MailSetupError, normalizeMailHost } from "./host";
import { friendlyImapError, type MailReader } from "./imap";
import { openMailSecret, sealMailSecret } from "./secret";

/** Fixed RPC surface of the mail_connections migration. */
export interface MailCredentialStore {
  save(
    scope: WorkspaceScope,
    mailboxId: string,
    settings: {
      imapHost: string;
      imapPort: 993;
      username: string;
      secret: string;
    },
  ): Promise<void>;
  read(scope: WorkspaceScope): Promise<unknown>;
  status(scope: WorkspaceScope): Promise<unknown>;
  recordSync(
    scope: WorkspaceScope,
    results: { mailboxId: string; error: string | null }[],
  ): Promise<void>;
  remove(scope: WorkspaceScope, mailboxId: string): Promise<void>;
}
export type MailDependencies = {
  persistence: DemoCommandPersistence;
  credentials: MailCredentialStore;
  reader: MailReader;
  key: Buffer | null;
};

const credentialList = z.array(
  z.object({
    mailboxId: z.string(),
    imapHost: z.string(),
    imapPort: z.number(),
    username: z.string(),
    secret: z.string(),
  }),
);
export const statusList = z.array(
  z.object({
    mailboxId: z.string(),
    imapHost: z.string(),
    username: z.string(),
    connectedAt: z.string(),
    lastSyncAt: z.string().nullable(),
    lastError: z.string().nullable(),
  }),
);
const reply = (data: unknown, status = 200) =>
  Response.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
const scopeOf = (snapshot: DemoCommandSnapshot | null) =>
  snapshot?.selectionVersion === undefined
    ? null
    : {
        tenantId: snapshot.tenantId,
        selectionVersion: snapshot.selectionVersion,
      };

export async function handleMailStatus(deps: MailDependencies) {
  const current = await deps.persistence.read();
  const scope = scopeOf(current.data);
  if (!current.data || !scope)
    return reply(
      {
        error:
          current.status === 401 ? "Přihlaste se znovu." : "Data nelze načíst.",
      },
      current.status === 200 ? 503 : current.status,
    );
  try {
    const connections = statusList.parse(await deps.credentials.status(scope));
    return reply({ enabled: !!deps.key, connections });
  } catch {
    return reply({ error: "Stav schránek nelze načíst." }, 503);
  }
}

/**
 * Connect, disconnect and synchronize run through the ordinary command path: same-origin,
 * company selection and revision checks, and one CAS save of the inbox records.
 */
export async function handleMailCommand(
  request: Request,
  deps: MailDependencies,
) {
  let snapshot: DemoCommandSnapshot | null = null;
  let after: (() => Promise<string | null>) | null = null;
  let report: Record<string, unknown> = {};
  const persistence: DemoCommandPersistence = {
    read: async () => {
      const current = await deps.persistence.read();
      snapshot = current.data;
      return current;
    },
    save: deps.persistence.save,
  };
  const apply = async (
    state: DemoCommandSnapshot["state"],
    command: MailCommand,
  ) => {
    const scope = scopeOf(snapshot);
    if (!snapshot || !scope)
      throw new Error("Připojení schránky vyžaduje přihlášení k firmě.");
    if (!deps.key)
      throw new Error(
        "Připojení e-mailu zatím není na serveru zapnuté. Kontaktujte správce.",
      );
    const key = deps.key;
    if (command.kind === "mail-connect") {
      if (snapshot.role !== "owner")
        throw new Error("Schránku může připojit jen vlastník firmy.");
      const imapHost = normalizeMailHost(command.imapHost);
      if (!imapHost) throw new Error("Neplatný název serveru.");
      const settings = {
        imapHost,
        username: command.username,
        password: command.password,
      };
      try {
        await deps.reader.verify(settings);
      } catch (error) {
        throw new MailSetupError(friendlyImapError(error));
      }
      const connected = connectMailbox(
        state,
        {
          address: command.address,
          label: command.label,
          provider: providerLabel(imapHost),
        },
        `mbx-${randomUUID().replaceAll("-", "").slice(0, 16)}`,
      );
      after = async () => {
        await deps.credentials.save(scope, connected.mailboxId, {
          imapHost,
          imapPort: 993,
          username: command.username,
          secret: sealMailSecret(
            key,
            scope.tenantId,
            connected.mailboxId,
            command.password,
          ),
        });
        return null;
      };
      report = { mailboxId: connected.mailboxId };
      return connected.state;
    }
    if (command.kind === "mail-disconnect") {
      if (snapshot.role !== "owner")
        throw new Error("Schránku může odpojit jen vlastník firmy.");
      const next = disconnectMailbox(state, command.mailboxId);
      after = async () => {
        await deps.credentials.remove(scope, command.mailboxId);
        return null;
      };
      return next;
    }
    // Synchronize every connected mailbox; one failing mailbox does not stop the others.
    const credentials = credentialList.parse(
      await deps.credentials.read(scope),
    );
    const connected = (state.mailboxes ?? []).filter(
      (box) => box.connection === "connected",
    );
    if (!connected.length) throw new Error("Není připojená žádná schránka.");
    const known = new Set(state.mails.map((mail) => mail.id));
    const results = await Promise.all(
      connected.map(async (box) => {
        const credential = credentials.find((c) => c.mailboxId === box.id);
        if (!credential)
          return {
            mailboxId: box.id,
            error: "Chybí přihlašovací údaje. Připojte schránku znovu.",
            fetched: [],
          };
        try {
          const password = openMailSecret(
            key,
            scope.tenantId,
            box.id,
            credential.secret,
          );
          const fetched = await deps.reader.fetchRecent(
            {
              imapHost: credential.imapHost,
              username: credential.username,
              password,
            },
            box.id,
            known,
          );
          return { mailboxId: box.id, error: null, fetched };
        } catch (error) {
          return {
            mailboxId: box.id,
            error: friendlyImapError(error),
            fetched: [],
          };
        }
      }),
    );
    let next = state,
      added = 0,
      full = false;
    for (const result of results) {
      const merged = mergeFetchedMail(next, result.mailboxId, result.fetched);
      next = merged.state;
      added += merged.added;
      full ||= merged.full;
    }
    const summary = results.map(({ mailboxId, error }) => ({
      mailboxId,
      error,
    }));
    after = async () => {
      await deps.credentials.recordSync(scope, summary);
      return null;
    };
    report = { added, full, results: summary };
    return next;
  };
  const response = await handleDemoCommand(
    request,
    persistence,
    mailCommandSchema,
    apply,
    { stockEffects: false },
  );
  if (!response.ok) return response;
  const body = await response.json();
  const finish = after as (() => Promise<string | null>) | null;
  if (finish)
    try {
      await finish();
    } catch {
      return reply(
        {
          ...body,
          ...report,
          error:
            "Změna se uložila, ale stav připojení se nepodařilo potvrdit. Zkuste to znovu.",
        },
        200,
      );
    }
  return reply({ ...body, ...report });
}
