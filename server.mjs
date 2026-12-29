// Point Analytics — servidor da Shard Cloud: entrega o app (dist/) e a API (/api) ligada ao Postgres.
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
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
// CSP: scripts só do próprio app; os <script> inline do index.html entram pelo hash, calculado ao subir.
const inlines = (() => {
  try { return [...readFileSync(join(DIST, "index.html"), "utf8").matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => `'sha256-${createHash("sha256").update(m[1]).digest("base64")}'`); }
  catch { return []; }
})();
const CSP = [
  "default-src 'self'",
  `script-src 'self' 'wasm-unsafe-eval' ${inlines.join(" ")}`.trim(), // wasm: decodificadores do leitor de PDF
  "worker-src 'self' blob:",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data: blob:",
  "connect-src 'self' https://fonts.googleapis.com https://fonts.gstatic.com",
  "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'",
].join("; ");
// rotas da tela (o resto que não é arquivo responde 404 com o app, que mostra a tela 404 própria)
const ROTAS_APP = /^\/(|dashboard|eventos|tipos|lotes|financeiro|fechamento|importar|historico|perfil|admin(\/(vendedores|usuarios))?)\/?$/;
const SEC = {
  "Content-Security-Policy": CSP,
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  "X-Frame-Options": "DENY",
};

await migrar();
await pool.query(de.ddl); // tabelas das duas etapas (idempotente)
await garantirMaster();

const servidor = createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? "/", "http://x");
    if (url.pathname === "/health") {
      const banco = await pool.query("SELECT 1").then(() => true, () => false);
      res.writeHead(banco ? 200 : 503, { ...SEC, "Content-Type": "application/json", "Cache-Control": "no-store" });
      return res.end(JSON.stringify({ ok: banco, banco, versao: VERSAO }));
    }
    if (url.pathname.startsWith("/api/")) return api(req, res, url, SEC);
    let caminho;
    try { caminho = decodeURIComponent(url.pathname); } catch { res.writeHead(400, SEC); return res.end("Endereço inválido"); }
    let path = normalize(join(DIST, caminho));
    if (!path.startsWith(DIST)) { res.writeHead(400, SEC); return res.end(); }
    let isFile = false;
    try { isFile = (await stat(path)).isFile(); } catch {}
    const status = isFile || ROTAS_APP.test(url.pathname) ? 200 : 404;
    if (!isFile) path = join(DIST, "index.html"); // fallback SPA (a tela 404 é do app)
    const ext = extname(path);
    const cache = ext === ".html" || path.endsWith("sw.js") || ext === ".webmanifest"
      ? "no-cache" : url.pathname.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "public, max-age=86400";
    res.writeHead(status, { ...SEC, "Content-Type": TYPES[ext] ?? "application/octet-stream", "Cache-Control": cache });
    res.end(await readFile(path));
  } catch (e) {
    console.error(e);
    if (!res.headersSent) res.writeHead(500, SEC);
    res.end("Erro interno");
  }
}).listen(PORT, () => console.log(`Point Analytics v${VERSAO} na porta ${PORT}`));

// Encerramento sem cortar pedidos: para de aceitar, espera os que estão no meio (até 8 s) e fecha o banco.
process.once("SIGTERM", () => {
  console.log("Encerrando…");
  setTimeout(() => process.exit(0), 8000).unref();
  servidor.close(() => pool.end().finally(() => process.exit(0)));
  servidor.closeIdleConnections?.();
});
