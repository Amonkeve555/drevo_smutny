import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AddressInfo } from "node:net";
import { SMTPServer } from "smtp-server";
import PostalMime from "postal-mime";
import {
  SmtpMailSender,
  MailSendError,
  classifySmtpError,
} from "../../src/server/mail/smtp";

/** Self-signed certificate for a throwaway local server; skipped without openssl. */
function certificate() {
  try {
    const dir = mkdtempSync(join(tmpdir(), "bh-smtp-"));
    execFileSync(
      "openssl",
      [
        "req",
        "-x509",
        "-newkey",
        "rsa:2048",
        "-nodes",
        "-keyout",
        join(dir, "key.pem"),
        "-out",
        join(dir, "cert.pem"),
        "-days",
        "1",
        "-subj",
        "/CN=smtp.test-firma.cz",
        "-addext",
        "subjectAltName=DNS:smtp.test-firma.cz",
      ],
      { stdio: "ignore" },
    );
    const result = {
      key: readFileSync(join(dir, "key.pem"), "utf8"),
      cert: readFileSync(join(dir, "cert.pem"), "utf8"),
    };
    rmSync(dir, { recursive: true, force: true });
    return result;
  } catch {
    return null;
  }
}
const tls = certificate();

test(
  "SMTP sender: TLS login, exact reply content, threading headers, failure classes",
  { skip: !tls && "openssl not available" },
  async () => {
    const received: { from: string; to: string[]; raw: Buffer }[] = [];
    let rejectRecipient = false;
    const server = new SMTPServer({
      secure: true,
      key: tls!.key,
      cert: tls!.cert,
      authMethods: ["PLAIN", "LOGIN"],
      onAuth(auth, _session, callback) {
        if (auth.username === "poptavky@firma.cz" && auth.password === "app")
          callback(null, { user: auth.username });
        else callback(new Error("Invalid credentials"));
      },
      onRcptTo(address, _session, callback) {
        if (rejectRecipient)
          callback(
            Object.assign(new Error("No such user"), { responseCode: 550 }),
          );
        else callback();
      },
      onData(stream, session, callback) {
        const chunks: Buffer[] = [];
        stream.on("data", (c: Buffer) => chunks.push(c));
        stream.on("end", () => {
          received.push({
            from: (session.envelope.mailFrom as { address: string }).address,
            to: session.envelope.rcptTo.map((r) => r.address),
            raw: Buffer.concat(chunks),
          });
          callback();
        });
      },
    });
    // The untrusted-certificate client hangs up during the handshake.
    server.on("error", () => {});
    await new Promise<void>((resolve) =>
      server.listen(0, "127.0.0.1", () => resolve()),
    );
    const port = (server.server.address() as AddressInfo).port;
    const sender = new SmtpMailSender(undefined, {
      address: "127.0.0.1",
      port,
      ca: tls!.cert,
    });
    const settings = {
      smtpHost: "smtp.test-firma.cz",
      smtpPort: 465 as const,
      username: "poptavky@firma.cz",
      password: "app",
    };
    const envelope = {
      mailboxId: "mbx-1",
      from: "poptavky@firma.cz",
      fromName: "Dřevo Smutný",
      to: "jana@zakaznik.cz",
      subject: "Re: Poptávka modřín 22 m²",
      inReplyTo: "<poptavka-1@zakaznik.cz>",
    };
    try {
      await sender.verify(settings);
      const body = "Dobrý den,\nposíláme nabídku na 22 m² modřínu.\nDěkujeme";
      const sent = await sender.send(settings, envelope, body);
      assert.equal(received.length, 1);
      assert.equal(received[0].from, "poptavky@firma.cz");
      assert.deepEqual(received[0].to, ["jana@zakaznik.cz"]);
      assert.deepEqual(received[0].raw.toString(), sent.raw.toString());
      const parsed = await PostalMime.parse(received[0].raw);
      assert.equal(parsed.subject, envelope.subject);
      assert.equal(parsed.text?.trim(), body);
      assert.equal(parsed.inReplyTo, envelope.inReplyTo);
      assert.equal(parsed.messageId, sent.messageId);
      assert.equal((parsed.from as { name: string }).name, "Dřevo Smutný");
      // Wrong password: certainly not sent.
      await assert.rejects(
        sender.send({ ...settings, password: "x" }, envelope, body),
        (e: unknown) => e instanceof MailSendError && e.outcome === "failed",
      );
      // Rejected recipient: certainly not sent.
      rejectRecipient = true;
      await assert.rejects(
        sender.send(settings, envelope, body),
        (e: unknown) => e instanceof MailSendError && e.outcome === "failed",
      );
      // Untrusted certificate: refused before login.
      await assert.rejects(
        new SmtpMailSender(undefined, {
          address: "127.0.0.1",
          port,
          ca: "",
        }).verify(settings),
      );
      assert.equal(received.length, 1);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    // A connection lost during DATA without a server answer may have been delivered.
    assert.equal(
      classifySmtpError({ code: "ESOCKET", command: "DATA" }).outcome,
      "uncertain",
    );
    assert.equal(classifySmtpError({ code: "ETIMEDOUT" }).outcome, "uncertain");
    assert.equal(
      classifySmtpError({ code: "EMESSAGE", responseCode: 554 }).outcome,
      "failed",
    );
    assert.equal(classifySmtpError({ code: "EAUTH" }).outcome, "failed");
  },
);
