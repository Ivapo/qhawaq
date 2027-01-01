// The built site two folders deep, for gate B11: node deep.mjs PORT. Nothing above it is there.

import { createReadStream, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, resolve, sep } from "node:path";

const dist = resolve(import.meta.dirname, "../dist");
const AT = "/two/folders/";
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".wasm": "application/wasm",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
};

createServer((request, response) => {
  const { pathname } = new URL(request.url, "http://localhost");
  const path = resolve(dist, pathname.slice(AT.length) || "index.html");
  const file = pathname.startsWith(AT) && (path + sep).startsWith(join(dist, sep)) && statSync(path, { throwIfNoEntry: false });
  if (!file || !file.isFile()) {
    response.writeHead(404).end();
    return;
  }
  response.writeHead(200, { "Content-Type": TYPES[extname(path)] ?? "application/octet-stream" });
  createReadStream(path).pipe(response);
}).listen(Number(process.argv[2]), "localhost");
