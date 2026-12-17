import assert from "node:assert/strict";
import { test } from "node:test";
import { recoveryOrigin } from "../../src/server/supabase/recovery";

test("recovery accepts the canonical origin and both existing production origins", () => {
  for (const origin of [
    "https://untangle-team.vercel.app",
    "https://business-hub-weld.vercel.app",
    "https://business-hub-aib-iz.vercel.app",
  ]) {
    assert.equal(recoveryOrigin(origin), true, origin);
  }
  for (const origin of [
    "http://untangle-team.vercel.app",
    "https://untangle-team.vercel.app.example.invalid",
    "https://untangle.vercel.app",
    "https://business-hub-git-main-aib-iz.vercel.app",
  ]) {
    assert.equal(recoveryOrigin(origin), false, origin);
  }
});
