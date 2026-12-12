import { createHash } from "node:crypto";
import { readdir, readFile, writeFile } from "node:fs/promises";
const files = [
  "index.html",
  "tests/baseline/completed-workflow.json",
  ...(await readdir("tests/baseline/reference"))
    .sort()
    .map((name) => `tests/baseline/reference/${name}`),
];
const hashes = {};
for (const file of files)
  hashes[file] = createHash("sha256")
    .update(await readFile(file))
    .digest("hex");
await writeFile(
  "tests/baseline/manifest.json",
  JSON.stringify(
    {
      captured: "2026-12-11",
      platform: "macOS / Google Chrome",
      locale: "cs-CZ",
      timezone: "Europe/Prague",
      fixedClock: "2026-12-11T12:00:00Z",
      viewportSizes: [
        [1440, 900],
        [1024, 768],
        [768, 1024],
        [390, 844],
      ],
      hashes,
    },
    null,
    2,
  ) + "\n",
);
