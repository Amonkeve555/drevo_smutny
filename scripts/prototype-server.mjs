import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
// Only the audited reference is exposed. No directory listing or file traversal.
createServer(async (req, res) => {
  if (
    !["/", "/index.html"].includes(
      new URL(req.url, "http://localhost").pathname,
    )
  ) {
    res.writeHead(404).end();
    return;
  }
  res.writeHead(200, {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(await readFile(new URL("../index.html", import.meta.url)));
}).listen(4174, "127.0.0.1");
