import { test } from "node:test";
import assert from "node:assert/strict";
import { businessDb, firstActor, secondActor } from "../helpers/business-db";
import { TeamRepository } from "../../src/server/business/team-repository";
import {
  DocumentRepository,
  type DocumentUpload,
} from "../../src/server/documents/repository";
import { handleDocuments } from "../../src/server/documents/handler";
import {
  attachmentDisposition,
  cleanFileName,
  detectDocumentType,
  documentListSchema,
} from "../../src/domain/documents";

const pdf = (text = "fiktivní dodací list") =>
  new TextEncoder().encode(`%PDF-1.4\n${text}\n%%EOF`);
const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1]);
const upload = (over: Partial<DocumentUpload> = {}): DocumentUpload => ({
  id: crypto.randomUUID(),
  fileName: "Dodací list.pdf",
  mediaType: "application/pdf",
  visibility: "members",
  orderId: null,
  content: pdf(),
  ...over,
});

async function setup() {
  const env = await businessDb();
  await env.login();
  const team = new TeamRepository(env.rpc);
  const owner = await team.load();
  const ownerScope = {
    tenantId: owner.tenantId,
    selectionVersion: owner.selectionVersion,
  };
  await env.db.exec("reset role");
  const orderId = (
    await env.db.query<{ id: string }>(
      "select id from public.bh_orders where tenant_id=$1 order by position limit 1",
      [owner.tenantId],
    )
  ).rows[0]?.id;
  await env.login();
  /** Grants secondActor a role in the owner's company and selects it, as an accepted invitation would. */
  const joinAs = async (role: "operator" | "viewer") => {
    await env.login(secondActor);
    await team.load();
    await env.db.exec("reset role");
    await env.db.query(
      "insert into public.bh_memberships(tenant_id,user_id,role) values($1,$2,$3) on conflict (tenant_id,user_id) do update set role=excluded.role",
      [owner.tenantId, secondActor, role],
    );
    await env.db.query(
      "update public.bh_workspace_selections set tenant_id=$1,selection_version=selection_version+1 where user_id=$2",
      [owner.tenantId, secondActor],
    );
    const v = (
      await env.db.query<{ selection_version: number }>(
        "select selection_version from public.bh_workspace_selections where user_id=$1",
        [secondActor],
      )
    ).rows[0].selection_version;
    await env.login(secondActor);
    return { tenantId: owner.tenantId, selectionVersion: v };
  };
  return { ...env, ownerScope, orderId, joinAs };
}

test("owners upload, list, download and replay company documents; content and type are verified in the database", async () => {
  const { db, login, rpc, ownerScope, orderId } = await setup();
  try {
    assert.ok(orderId, "demo company has an order to attach to");
    const repo = new DocumentRepository(rpc);
    const first = upload({ orderId });
    const saved = await repo.upload(ownerScope, first);
    assert.equal(saved.orderId, orderId);
    assert.equal(saved.size, first.content.byteLength);
    assert.equal(saved.canManage, true);
    assert.deepEqual(
      await repo.upload(ownerScope, first),
      saved,
      "exact replay",
    );
    await assert.rejects(
      repo.upload(ownerScope, { ...first, content: pdf("jiný obsah") }),
      "id reuse with other content fails",
    );
    await assert.rejects(
      repo.upload(ownerScope, upload({ content: png })),
      /unsupported/,
      "PDF name with PNG bytes",
    );
    const bad = await rpc("mutate_document", {
      expected_tenant: ownerScope.tenantId,
      expected_selection: ownerScope.selectionVersion,
      command: {
        kind: "upload",
        id: crypto.randomUUID(),
        fileName: "../tajné.pdf",
        mediaType: "application/pdf",
        visibility: "members",
        orderId: null,
        content: Buffer.from(pdf()).toString("base64"),
      },
    });
    assert.ok(bad.error, "path-like names are rejected by the database");
    await assert.rejects(
      repo.upload(ownerScope, upload({ orderId: "neexistuje" })),
      "order link must exist in the same company",
    );
    const text = await repo.upload(
      ownerScope,
      upload({
        fileName: "poznámka.txt",
        mediaType: "text/plain",
        content: new TextEncoder().encode("Fiktivní poznámka"),
      }),
    );
    const list = await repo.list(ownerScope, null, null, 1);
    assert.equal(list.items.length, 1);
    assert.equal(list.items[0].id, text.id);
    assert.equal(list.nextBeforeId, text.id);
    const next = await repo.list(ownerScope, null, list.nextBeforeId, 10);
    assert.deepEqual(
      next.items.map((d) => d.id),
      [saved.id],
    );
    assert.equal(
      (await repo.list(ownerScope, orderId!, null, 10)).items.length,
      1,
    );
    assert.equal(list.usedBytes, saved.size + text.size);
    const got = await repo.download(ownerScope, saved.id);
    assert.deepEqual(got.bytes, first.content);
    const activity = (await repo.list(ownerScope, null, null, 10)).activity;
    assert.deepEqual(
      activity.map((a) => a.kind),
      ["downloaded", "uploaded", "uploaded"],
    );
    // Removing the order (as fictional reset does) keeps the document and drops only the link.
    await db.exec("reset role");
    await db.query(
      "delete from public.bh_delivery_stops where tenant_id=$1 and order_id=$2",
      [ownerScope.tenantId, orderId],
    );
    await db.query(
      "delete from public.bh_orders where tenant_id=$1 and id=$2",
      [ownerScope.tenantId, orderId],
    );
    await login();
    const unlinked = (await repo.list(ownerScope, null, null, 10)).items.find(
      (d) => d.id === saved.id,
    );
    assert.equal(unlinked?.orderId, null);
  } finally {
    await db.close();
  }
});

test("updates and deletes require the current revision; deleted content is gone but history stays", async () => {
  const { db, rpc, ownerScope } = await setup();
  try {
    const repo = new DocumentRepository(rpc);
    const d = await repo.upload(ownerScope, upload());
    const updated = await repo.mutate(ownerScope, {
      kind: "update",
      id: d.id,
      expectedRevision: 1,
      visibility: "owners",
      orderId: null,
    });
    assert.equal("revision" in updated && updated.revision, 2);
    await assert.rejects(
      repo.mutate(ownerScope, {
        kind: "update",
        id: d.id,
        expectedRevision: 1,
        visibility: "members",
        orderId: null,
      }),
      /changed/,
    );
    await repo.mutate(ownerScope, {
      kind: "delete",
      id: d.id,
      expectedRevision: 2,
      confirmed: true,
    });
    await assert.rejects(repo.download(ownerScope, d.id));
    assert.equal((await repo.list(ownerScope, null, null, 10)).items.length, 0);
    await db.exec("reset role");
    assert.equal(
      (await db.query("select 1 from public.bh_document_contents")).rows.length,
      0,
    );
    assert.deepEqual(
      (
        await db.query<{ kind: string }>(
          "select kind from public.bh_document_events order by id",
        )
      ).rows.map((r) => r.kind),
      ["uploaded", "updated", "deleted"],
    );
  } finally {
    await db.close();
  }
});

test("roles: viewers read team documents only, operators manage only their own team documents, owner-only files stay hidden", async () => {
  const { db, login, rpc, ownerScope, joinAs } = await setup();
  try {
    const repo = new DocumentRepository(rpc);
    const team = await repo.upload(ownerScope, upload());
    const secret = await repo.upload(
      ownerScope,
      upload({ fileName: "Smlouva.pdf", visibility: "owners" }),
    );
    const viewer = await joinAs("viewer");
    const seen = await repo.list(viewer, null, null, 10);
    assert.deepEqual(
      seen.items.map((d) => d.id),
      [team.id],
    );
    assert.equal(seen.items[0].canManage, false);
    assert.deepEqual(seen.activity, [], "access history is owner-only");
    await repo.download(viewer, team.id);
    await assert.rejects(repo.download(viewer, secret.id));
    await assert.rejects(repo.upload(viewer, upload()), "viewer cannot upload");
    assert.equal(
      (await db.query("select id from public.bh_documents")).rows.length,
      1,
      "RLS hides owner-only rows from direct reads",
    );
    assert.equal(
      (await db.query("select 1 from public.bh_document_events")).rows.length,
      0,
    );
    await assert.rejects(
      db.query("select * from public.bh_document_contents"),
      "content table has no grants",
    );
    await assert.rejects(
      db.query("update public.bh_documents set visibility='members'"),
    );

    const operator = await joinAs("operator");
    await assert.rejects(
      repo.upload(operator, upload({ visibility: "owners" })),
      "operators cannot create owner-only files",
    );
    const own = await repo.upload(
      operator,
      upload({ fileName: "foto.png", mediaType: "image/png", content: png }),
    );
    assert.equal(own.canManage, true);
    await assert.rejects(
      repo.mutate(operator, {
        kind: "delete",
        id: team.id,
        expectedRevision: 1,
        confirmed: true,
      }),
      "operators cannot delete files uploaded by others",
    );
    await assert.rejects(
      repo.mutate(operator, {
        kind: "update",
        id: own.id,
        expectedRevision: 1,
        visibility: "owners",
        orderId: null,
      }),
    );
    await repo.mutate(operator, {
      kind: "delete",
      id: own.id,
      expectedRevision: 1,
      confirmed: true,
    });
    // A stale selection (company switched elsewhere) is refused even for a valid member.
    await assert.rejects(
      repo.list(
        { ...operator, selectionVersion: operator.selectionVersion - 1 },
        null,
        null,
        10,
      ),
    );
    await login();
    const owner = await repo.list(ownerScope, null, null, 10);
    assert.equal(owner.items.length, 2);
    assert.ok(owner.activity.some((a) => a.kind === "deleted"));
  } finally {
    await db.close();
  }
});

test("another company can neither list nor download nor change foreign documents", async () => {
  const { db, login, rpc, ownerScope } = await setup();
  try {
    const repo = new DocumentRepository(rpc);
    const d = await repo.upload(ownerScope, upload());
    await login(secondActor);
    const other = await new TeamRepository(rpc).load();
    const otherScope = {
      tenantId: other.tenantId,
      selectionVersion: other.selectionVersion,
    };
    assert.notEqual(otherScope.tenantId, ownerScope.tenantId);
    await assert.rejects(repo.list(ownerScope, null, null, 10));
    await assert.rejects(repo.download(ownerScope, d.id));
    await assert.rejects(repo.download(otherScope, d.id));
    await assert.rejects(
      repo.mutate(otherScope, {
        kind: "delete",
        id: d.id,
        expectedRevision: 1,
        confirmed: true,
      }),
    );
    assert.equal((await repo.list(otherScope, null, null, 10)).items.length, 0);
    assert.equal(
      (await db.query("select 1 from public.bh_documents")).rows.length,
      0,
    );
    // Same document id in another company is a separate record, not a replay.
    const mine = await repo.upload(otherScope, upload({ id: d.id }));
    assert.equal(mine.id, d.id);
    await login(firstActor);
    assert.equal(
      (await repo.download(ownerScope, d.id)).bytes.byteLength,
      d.size,
    );
  } finally {
    await db.close();
  }
});

test("company quota is enforced atomically", async () => {
  const { db, rpc, ownerScope } = await setup();
  try {
    const repo = new DocumentRepository(rpc);
    const big = new Uint8Array(3 * 1024 * 1024);
    big.set(pdf());
    for (let i = 0; i < 16; i++)
      await repo.upload(ownerScope, upload({ content: big }));
    await assert.rejects(
      repo.upload(ownerScope, upload({ content: big })),
      /quota/,
    );
  } finally {
    await db.close();
  }
});

test("names and types are validated before upload and downloads are forced attachments", async () => {
  assert.equal(cleanFileName("C:\\fakes\\nabídka.pdf"), "nabídka.pdf");
  assert.equal(cleanFileName(".env"), null);
  assert.equal(cleanFileName("bez přípony"), null);
  assert.equal(cleanFileName('a"b.pdf'), null);
  assert.equal(detectDocumentType("x.pdf", pdf()), "application/pdf");
  assert.equal(detectDocumentType("x.pdf", png), null);
  assert.equal(
    detectDocumentType("x.html", new TextEncoder().encode("<html>")),
    null,
  );
  assert.equal(detectDocumentType("x.csv", new Uint8Array([0xff, 0xfe])), null);
  const disposition = attachmentDisposition('Nabídka "Z-1"; x.pdf');
  assert.ok(
    disposition.startsWith('attachment; filename="Nabidka _Z-1__ x.pdf";'),
  );
  assert.ok(
    disposition.endsWith(
      `filename*=UTF-8''${encodeURIComponent('Nabídka "Z-1"; x.pdf')}`,
    ),
  );

  const scope = { tenantId: firstActor, selectionVersion: 1 };
  let uploaded: DocumentUpload | null = null;
  let auth = true;
  const access = {
    authorize: async () => auth,
    list: async () =>
      documentListSchema.parse({
        items: [],
        nextBeforeId: null,
        role: "owner",
        usedBytes: 0,
        quotaBytes: 1,
        activity: [],
      }),
    download: async () => ({
      meta: {
        id: firstActor,
        fileName: "skript.txt",
        mediaType: "text/plain" as const,
        size: 5,
        sha256: "0".repeat(64),
        visibility: "members" as const,
        orderId: null,
        revision: 1,
        uploadedAt: "2026-12-14T00:00:00Z",
        uploadedByMe: true,
        canManage: true,
      },
      bytes: new TextEncoder().encode("<svg>"),
    }),
    upload: async (_: unknown, u: DocumentUpload) => {
      uploaded = u;
      return { ok: true };
    },
    mutate: async () => ({ ok: true }),
  };
  const post = (form: FormData, origin = "http://localhost:3000") =>
    handleDocuments(
      new Request("http://localhost:3000/api/documents", {
        method: "POST",
        headers: { origin },
        body: form,
      }),
      access,
    );
  const form = (file: File, extra: Record<string, string> = {}) => {
    const f = new FormData();
    f.set("tenantId", scope.tenantId);
    f.set("selectionVersion", "1");
    f.set("id", crypto.randomUUID());
    f.set("visibility", "members");
    f.set("orderId", "");
    for (const [k, v] of Object.entries(extra)) f.set(k, v);
    f.set("file", file);
    return f;
  };
  assert.equal(
    (await post(form(new File([pdf()], "a.pdf")), "https://foreign.test"))
      .status,
    403,
  );
  auth = false;
  assert.equal((await post(form(new File([pdf()], "a.pdf")))).status, 401);
  auth = true;
  assert.equal((await post(form(new File([png], "a.pdf")))).status, 415);
  assert.equal(
    (await post(form(new File(["<script>"], "a.html")))).status,
    415,
  );
  assert.equal(
    (await post(form(new File([new Uint8Array(3 * 1024 * 1024 + 1)], "a.pdf"))))
      .status,
    413,
  );
  assert.equal(
    (await post(form(new File([pdf()], "a.pdf"), { extra: "x" }))).status,
    400,
  );
  const ok = await post(form(new File([pdf()], "složka/Faktura.PDF")));
  assert.equal(ok.status, 200);
  assert.equal(uploaded!.fileName, "Faktura.PDF");
  assert.equal(uploaded!.mediaType, "application/pdf");
  assert.equal(uploaded!.orderId, null);

  const get = (query: string) =>
    handleDocuments(
      new Request("http://localhost:3000/api/documents" + query, {
        headers: {
          "x-workspace-id": scope.tenantId,
          "x-workspace-selection": "1",
        },
      }),
      access,
    );
  assert.equal((await get("?limit=51")).status, 400);
  assert.equal((await get(`?id=${firstActor}&order=Z1`)).status, 400);
  assert.equal((await get("?order=../x")).status, 400);
  const file = await get(`?id=${firstActor}`);
  assert.equal(file.status, 200);
  assert.match(file.headers.get("content-disposition")!, /^attachment;/);
  assert.equal(file.headers.get("x-content-type-options"), "nosniff");
  assert.match(file.headers.get("content-security-policy")!, /sandbox/);
  assert.equal(file.headers.get("cache-control"), "private, no-store");
  assert.equal(await file.text(), "<svg>");
});
