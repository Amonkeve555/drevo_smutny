import { serverSupabase } from "@/server/supabase/client";
import {
  readCloudWorkspace,
  saveCloudWorkspace,
} from "@/server/supabase/workspace";
import type { MailCredentialStore } from "./handler";
import { ImapMailReader } from "./imap";
import { readMailKey } from "./secret";
import { MicrosoftOAuth, readMicrosoftConfig } from "./microsoft";
import { SmtpMailSender } from "./smtp";

/** Production wiring: the signed-in user's Supabase session and the fixed mail RPCs. */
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
  updateSecret: async (scope, mailbox, previous, secret) =>
    void (await call("update_mail_secret", {
      ...scoped(scope),
      mailbox,
      previous,
      secret,
    })),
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
export const cloudMailDeps = () => ({
  persistence: { read: readCloudWorkspace, save: saveCloudWorkspace },
  credentials,
  reader: new ImapMailReader(),
  sender: new SmtpMailSender(),
  key: readMailKey(),
  microsoft: microsoftAuth(),
});
export const microsoftAuth = () => {
  const config = readMicrosoftConfig();
  return config ? new MicrosoftOAuth(config) : null;
};
