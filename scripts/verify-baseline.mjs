import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
// Original source is archived in Git; only immutable screenshot/fixture evidence lives here.
const manifests = [
  "tests/baseline/manifest.json",
  "tests/baseline/case-reference-manifest.json",
  "tests/baseline/original-orders/manifest.json",
];
let count = 0;
for (const name of manifests) {
  const manifest = JSON.parse(await readFile(name, "utf8"));
  for (const [path, expected] of Object.entries(manifest.hashes)) {
    if (path === "index.html") continue;
    const actual = createHash("sha256")
      .update(await readFile(path))
      .digest("hex");
    assert.equal(actual, expected, `Archived reference changed: ${path}`);
    count++;
  }
}
console.log(
  `Verified ${count} archived reference files. Original HTML: Git commit 33ca7ec9cc4f8059621a1f528ce52c7a298edaaf.`,
);
