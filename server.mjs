// Point Analytics — servidor da Shard Cloud: entrega o app (dist/) e a API (/api) ligada ao Postgres.
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import { migrar, pool } from "./server/db.mjs";
import { de, garantirMaster } from "./server/auth.mjs";
import { api } from "./server/api.mjs";

const DIST = fileURLToPath(new URL("./dist", import.meta.url));
const PORT = Number(process.env.PORT) || 80;
const VERSAO = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")).version;
const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css",
  ".png": "image/png", ".svg": "image/svg+xml", ".json": "application/json",
  ".webmanifest": "application/manifest+json", ".ico": "image/x-icon", ".woff2": "font/woff2",
};
const SEC = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  "X-Frame-Options": "DENY",
};

await migrar();
await pool.query(de.ddl); // tabelas das duas etapas (idempotente)
await garantirMaster();

createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? "/", "http://x");
    if (url.pathname === "/health") {
      await pool.query("SELECT 1");
      res.writeHead(200, SEC); return res.end("ok");
    }
    if (url.pathname.startsWith("/api/")) return api(req, res, url, SEC);
    let caminho;
    try { caminho = decodeURIComponent(url.pathname); } catch { res.writeHead(400, SEC); return res.end("Endereço inválido"); }
    let path = normalize(join(DIST, caminho));
    if (!path.startsWith(DIST)) { res.writeHead(400, SEC); return res.end(); }
    let isFile = false;
    try { isFile = (await stat(path)).isFile(); } catch {}
    if (!isFile) path = join(DIST, "index.html"); // fallback SPA (a tela 404 é do app)
    const ext = extname(path);
    const cache = ext === ".html" || path.endsWith("sw.js") || ext === ".webmanifest"
      ? "no-cache" : url.pathname.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "public, max-age=86400";
    res.writeHead(200, { ...SEC, "Content-Type": TYPES[ext] ?? "application/octet-stream", "Cache-Control": cache });
    res.end(await readFile(path));
  } catch (e) {
    console.error(e);
    if (!res.headersSent) res.writeHead(500, SEC);
    res.end("Erro interno");
  }
}).listen(PORT, () => console.log(`Point Analytics v${VERSAO} na porta ${PORT}`));
