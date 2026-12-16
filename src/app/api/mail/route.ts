import { cloudEnabled } from "@/server/supabase/config";
import { serverSupabase } from "@/server/supabase/client";
import {
  readCloudWorkspace,
  saveCloudWorkspace,
} from "@/server/supabase/workspace";
import {
  handleMailCommand,
  handleMailStatus,
  type MailCredentialStore,
} from "@/server/mail/handler";
import { ImapMailReader } from "@/server/mail/imap";
import { readMailKey } from "@/server/mail/secret";
import { SmtpMailSender } from "@/server/mail/smtp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const call = async (name: string, args: Record<string, unknown>) => {
  const client = await serverSupabase();
  const { data, error } = await client.rpc(name, args);
  if (error) throw new Error("Mailbox RPC failed");
  return data as unknown;
};
const scoped = (scope: { tenantId: string; selectionVersion: number }) => ({
  expected_tenant: scope.tenantId,
  expected_selection: scope.selectionVersion,
});
const credentials: MailCredentialStore = {
  save: async (scope, mailbox, settings) =>
    void (await call("save_mail_credential", {
      ...scoped(scope),
      mailbox,
      settings,
    })),
  read: (scope) => call("read_mail_credentials", scoped(scope)),
  status: (scope) => call("mail_connection_status", scoped(scope)),
  recordSync: async (scope, results) =>
    void (await call("record_mail_sync", { ...scoped(scope), results })),
  remove: async (scope, mailbox) =>
    void (await call("delete_mail_credential", { ...scoped(scope), mailbox })),
  beginSend: (scope, input) =>
    call("begin_mail_send", {
      ...scoped(scope),
      mail: input.mailId,
      mailbox: input.mailboxId,
      payload_hash: input.payloadHash,
      recipient: input.recipient,
      subject: input.subject,
    }),
  completeSend: async (scope, id, outcome, providerMessageId, error) =>
    void (await call("complete_mail_send", {
      ...scoped(scope),
      send_id: id,
      outcome,
      provider_message_id: providerMessageId,
      error,
    })),
  resolveSend: (scope, mail, outcome) =>
    call("resolve_mail_send", { ...scoped(scope), mail, outcome }),
  listSends: (scope) => call("list_mail_sends", scoped(scope)),
};
const deps = () => ({
  persistence: { read: readCloudWorkspace, save: saveCloudWorkspace },
  credentials,
  reader: new ImapMailReader(),
  sender: new SmtpMailSender(),
  key: readMailKey(),
});
const unavailable = () =>
  Response.json(
    { error: "Připojení e-mailu je dostupné jen v cloudové verzi." },
    { status: 404 },
  );

export async function GET() {
  if (!cloudEnabled()) return unavailable();
  return handleMailStatus(deps());
}
export async function POST(request: Request) {
  if (!cloudEnabled()) return unavailable();
  return handleMailCommand(request, deps());
}
