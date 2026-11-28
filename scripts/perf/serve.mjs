// Static server for a built dist/client with brotli, the app's cache headers and the SPA fallback.
// Usage: node serve.mjs <dir> <port>. Stands in for Cloudflare's edge (which compresses); /api/* answers 404.
import { createServer } from "node:http";
import { readFileSync, existsSync, statSync } from "node:fs";
import { brotliCompressSync, constants } from "node:zlib";
import { join, extname } from "node:path";
const [dir, port] = [process.argv[2], Number(process.argv[3])];
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".webp": "image/webp", ".png": "image/png", ".woff2": "font/woff2", ".ico": "image/x-icon", ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml", ".json": "application/json" };
const cache = new Map();
createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (path.startsWith("/api/")) return res.writeHead(404, { "content-type": "application/json" }).end('{"error":"static"}');
  let file = join(dir, path);
  if (!file.startsWith(dir) || !existsSync(file) || statSync(file).isDirectory()) file = join(dir, "index.html");
  const ext = extname(file);
  let entry = cache.get(file);
  if (!entry) {
    const raw = readFileSync(file);
    const compress = [".html", ".js", ".css", ".svg", ".json", ".webmanifest"].includes(ext);
    entry = { body: compress ? brotliCompressSync(raw, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } }) : raw, compress };
    cache.set(file, entry);
  }
  const headers = { "content-type": types[ext] ?? "application/octet-stream", "content-length": entry.body.length, "cache-control": path.startsWith("/assets/") ? "public, max-age=31536000, immutable" : ext === ".png" ? "public, max-age=3600" : "public, max-age=0, must-revalidate" };
  if (entry.compress) headers["content-encoding"] = "br";
  res.writeHead(200, headers).end(entry.body);
}).listen(port, "127.0.0.1", () => console.log("serving", dir, "on", port));
