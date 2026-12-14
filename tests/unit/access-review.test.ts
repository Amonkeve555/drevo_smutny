import { test } from "node:test";
import assert from "node:assert/strict";
import { businessDb, firstActor, secondActor } from "../helpers/business-db";
import { TeamRepository } from "../../src/server/business/team-repository";
import { AccessReviewRepository } from "../../src/server/access/repository";
import { DocumentRepository } from "../../src/server/documents/repository";
import { handleAccessReview } from "../../src/server/access/handler";
import {
  accessFindings,
  type AccessReview,
} from "../../src/domain/access-review";

async function setup() {
  const env = await businessDb();
  await env.login();
  const team = new TeamRepository(env.rpc);
  const w = await team.load();
  const scope = { tenantId: w.tenantId, selectionVersion: w.selectionVersion };
  const join = async (role: "operator" | "viewer") => {
    await env.login(secondActor);
    await team.load();
    await env.db.exec("reset role");
    await env.db.query(
      "insert into public.bh_memberships(tenant_id,user_id,role) values($1,$2,$3) on conflict (tenant_id,user_id) do update set role=excluded.role",
      [w.tenantId, secondActor, role],
    );
    await env.db.query(
      "update public.bh_workspace_selections set tenant_id=$1,selection_version=selection_version+1 where user_id=$2",
      [w.tenantId, secondActor],
    );
    const v = (
      await env.db.query<{ selection_version: number }>(
        "select selection_version from public.bh_workspace_selections where user_id=$1",
        [secondActor],
      )
    ).rows[0].selection_version;
    await env.login(secondActor);
    return { tenantId: w.tenantId, selectionVersion: v };
  };
  return { ...env, scope, join };
}
const pdf = new TextEncoder().encode("%PDF-1.4\nfiktivní\n%%EOF");

test("owners see members and pending invitations and record a review bound to the current team revision", async () => {
  const { db, login, rpc, scope, join } = await setup();
  try {
    const repo = new AccessReviewRepository(rpc);
    let review = await repo.get(scope);
    assert.equal(review.members.length, 1);
    assert.equal(review.members[0].userId, firstActor);
    assert.equal(review.members[0].isMe, true);
    assert.equal(review.members[0].emailVerified, true);
    assert.deepEqual(review.reviews, []);
    review = await repo.mutate(scope, {
      kind: "confirm-review",
      teamRevision: review.teamRevision,
      confirmed: true,
    });
    assert.equal(review.reviews.length, 1);
    assert.equal(review.reviews[0].memberCount, 1);
    const staleRevision = review.teamRevision;

    // Membership change bumps the team revision; a review based on the old list fails.
    const viewer = await join("viewer");
    await assert.rejects(repo.get(viewer), "viewers cannot read the review");
    await assert.rejects(
      repo.mutate(viewer, {
        kind: "confirm-review",
        teamRevision: staleRevision,
        confirmed: true,
      }),
    );
    await db.exec("reset role");
    await db.query(
      "update public.bh_tenants set team_revision=team_revision+1 where id=$1",
      [scope.tenantId],
    );
    assert.equal(
      (await db.query("select 1 from public.bh_access_reviews")).rows.length,
      1,
    );
    const operator = await join("operator");
    await assert.rejects(repo.get(operator), "operators cannot read it either");
    assert.equal(
      (await db.query("select 1 from public.bh_access_reviews")).rows.length,
      0,
      "RLS hides reviews from non-owners",
    );
    await login();
    await assert.rejects(
      repo.mutate(scope, {
        kind: "confirm-review",
        teamRevision: staleRevision,
        confirmed: true,
      }),
      "stale team revision",
    );
    review = await repo.get(scope);
    assert.equal(review.members.length, 2);
    assert.equal(
      review.members.find((m) => m.userId === secondActor)?.role,
      "operator",
    );
    assert.ok(
      (
        await rpc("manage_access_review", {
          expected_tenant: scope.tenantId,
          expected_selection: scope.selectionVersion,
          command: {
            kind: "confirm-review",
            teamRevision: review.teamRevision,
            confirmed: false,
          },
        })
      ).error,
    );
  } finally {
    await db.close();
  }
});

test("retention removes only aged invitations, deleted-document tombstones and old downloads after an exact preview", async () => {
  const { db, login, rpc, scope } = await setup();
  try {
    const docs = new DocumentRepository(rpc);
    const keep = await docs.upload(scope, {
      id: crypto.randomUUID(),
      fileName: "aktivni.pdf",
      mediaType: "application/pdf",
      visibility: "members",
      orderId: null,
      content: pdf,
    });
    const gone = await docs.upload(scope, {
      id: crypto.randomUUID(),
      fileName: "smazany.pdf",
      mediaType: "application/pdf",
      visibility: "members",
      orderId: null,
      content: pdf,
    });
    await docs.download(scope, keep.id);
    await docs.download(scope, keep.id);
    await docs.mutate(scope, {
      kind: "delete",
      id: gone.id,
      expectedRevision: 1,
      confirmed: true,
    });
    await db.exec("reset role");
    const old = "now() - interval '400 days'";
    await db.query(
      `update public.bh_documents set deleted_at=${old} where id=$1`,
      [gone.id],
    );
    await db.query(
      `update public.bh_document_events set recorded_at=${old} where id=(select min(id) from public.bh_document_events where document_id=$1 and kind='downloaded')`,
      [keep.id],
    );
    const hash = (n: number) => n.toString(16).padStart(64, "0");
    await db.query(
      `insert into public.bh_team_invitations(tenant_id,id,email,role,token_hash,status,created_at,expires_at,created_by) values
       ($1,gen_random_uuid(),'stara@example.test','viewer',$2,'revoked',now()-interval '40 days',now()-interval '39 days',$4),
       ($1,gen_random_uuid(),'vyprsela@example.test','viewer',$3,'pending',now()-interval '40 days',now()-interval '39 days',$4),
       ($1,gen_random_uuid(),'nova@example.test','viewer',$5,'pending',now(),now()+interval '1 day',$4)`,
      [scope.tenantId, hash(1), hash(2), firstActor, hash(3)],
    );
    const auditBefore = (
      await db.query(
        "select count(*)::int n from public.bh_workspace_audit_events",
      )
    ).rows[0];
    await login();
    const repo = new AccessReviewRepository(rpc);
    const review = await repo.get(scope);
    const expected = review.retention.candidates;
    assert.deepEqual(expected, {
      invitations: 2,
      documents: 1,
      downloadEvents: 1,
    });
    assert.ok(
      accessFindings(review, Date.now()).some((f) =>
        f.text.includes("pozvánek vypršelo"),
      ),
    );
    await assert.rejects(
      repo.mutate(scope, {
        kind: "apply-retention",
        expected: { ...expected, invitations: 1 },
        confirmed: true,
      }),
      "preview mismatch",
    );
    const after = await repo.mutate(scope, {
      kind: "apply-retention",
      expected,
      confirmed: true,
    });
    assert.deepEqual(after.retention.candidates, {
      invitations: 0,
      documents: 0,
      downloadEvents: 0,
    });
    assert.equal(after.retention.runs.length, 1);
    assert.equal(after.retention.runs[0].documents, 1);
    await assert.rejects(
      repo.mutate(scope, {
        kind: "apply-retention",
        expected: after.retention.candidates,
        confirmed: true,
      }),
      "nothing to remove",
    );
    await db.exec("reset role");
    assert.deepEqual(
      (
        await db.query<{ email: string }>(
          "select email from public.bh_team_invitations",
        )
      ).rows.map((r) => r.email),
      ["nova@example.test"],
    );
    assert.deepEqual(
      (
        await db.query<{ id: string }>("select id from public.bh_documents")
      ).rows.map((r) => r.id),
      [keep.id],
    );
    assert.deepEqual(
      (
        await db.query<{ kind: string }>(
          "select kind from public.bh_document_events where document_id=$1 order by id",
          [keep.id],
        )
      ).rows.map((r) => r.kind),
      ["uploaded", "downloaded"],
    );
    assert.deepEqual(
      (
        await db.query(
          "select count(*)::int n from public.bh_workspace_audit_events",
        )
      ).rows[0],
      auditBefore,
      "workspace audit untouched",
    );
    await login();
    assert.equal(
      (await docs.download(scope, keep.id)).bytes.byteLength,
      pdf.byteLength,
    );
  } finally {
    await db.close();
  }
});

test("another company's owner cannot read or clean this company", async () => {
  const { db, login, rpc, scope } = await setup();
  try {
    await login(secondActor);
    const other = await new TeamRepository(rpc).load();
    const repo = new AccessReviewRepository(rpc);
    await assert.rejects(repo.get(scope));
    const own = await repo.get({
      tenantId: other.tenantId,
      selectionVersion: other.selectionVersion,
    });
    assert.deepEqual(
      own.members.map((m) => m.userId),
      [secondActor],
    );
  } finally {
    await db.close();
  }
});

test("findings flag missing or stale reviews, unverified and inactive members; HTTP guards hold", async () => {
  const now = Date.parse("2026-12-14T12:00:00Z");
  const base: AccessReview = {
    teamRevision: 3,
    members: [
      {
        userId: firstActor,
        email: "owner@example.test",
        role: "owner",
        emailVerified: true,
        lastActivityAt: null,
        isMe: true,
      },
      {
        userId: secondActor,
        email: "member@example.test",
        role: "viewer",
        emailVerified: false,
        lastActivityAt: "2026-01-01T00:00:00Z",
        isMe: false,
      },
    ],
    invitations: [],
    reviews: [],
    retention: {
      candidates: { invitations: 0, documents: 0, downloadEvents: 0 },
      runs: [],
    },
  };
  const texts = accessFindings(base, now).map((f) => f.text);
  assert.ok(texts.some((t) => t.includes("nikdy") || t.includes("nikdo")));
  assert.ok(texts.some((t) => t.includes("není ověřený")));
  assert.ok(texts.some((t) => t.includes("member@example.test: ve firmě")));
  assert.ok(texts.some((t) => t.includes("jednoho vlastníka")));
  assert.ok(!texts.some((t) => t.startsWith("owner@example.test: ve firmě")));
  const reviewed = {
    ...base,
    reviews: [
      {
        id: "1",
        reviewerEmail: null,
        reviewedAt: "2026-08-01T00:00:00Z",
        memberCount: 2,
      },
    ],
  };
  assert.ok(
    accessFindings(reviewed, now).some((f) => f.text.includes("starší než")),
  );

  let calls = 0;
  const access = {
    authorize: async () => true,
    get: async () => base,
    mutate: async () => {
      calls++;
      return base;
    },
  };
  const post = (body: unknown, origin = "http://localhost:3000") =>
    handleAccessReview(
      new Request("http://localhost:3000/api/access", {
        method: "POST",
        headers: { origin, "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
      access,
    );
  const scope = { tenantId: firstActor, selectionVersion: 1 };
  assert.equal(
    (
      await post(
        {
          scope,
          command: { kind: "confirm-review", teamRevision: 3, confirmed: true },
        },
        "https://foreign.test",
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await post({
        scope,
        command: {
          kind: "apply-retention",
          expected: { invitations: 1 },
          confirmed: true,
        },
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await post({
        scope,
        command: { kind: "confirm-review", teamRevision: 3, confirmed: true },
      })
    ).status,
    200,
  );
  assert.equal(calls, 1);
  const get = await handleAccessReview(
    new Request("http://localhost:3000/api/access?x=1", {
      headers: { "x-workspace-id": firstActor, "x-workspace-selection": "1" },
    }),
    access,
  );
  assert.equal(get.status, 400);
});
