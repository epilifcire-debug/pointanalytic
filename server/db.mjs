// Postgres da Shard Cloud. O schema point_analytics é criado/atualizado sozinho ao subir o servidor.
import pg from "pg";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("Falta a variável DATABASE_URL (endereço do Postgres da Shard). Veja o .env.example.");
  process.exit(1);
}
// banco gerenciado costuma exigir SSL; DATABASE_SSL=false desliga (ex.: banco local ou rede privada sem SSL)
const ssl = process.env.DATABASE_SSL === "false" ? false : { rejectUnauthorized: false };
export const pool = new pg.Pool({ connectionString: url, ssl, max: 5, idleTimeoutMillis: 30000 });
// Sem isto, reiniciar o banco derruba o app: o erro de uma conexão parada vira exceção não tratada.
pool.on("error", (e) => console.error("Banco: conexão perdida", e.message));
pg.types.setTypeParser(1700, (v) => (v == null ? null : Number(v))); // numeric → number (valores em reais, 2 casas)
pg.types.setTypeParser(1082, (v) => v); // date fica "AAAA-MM-DD", sem fuso

export const q = (text, params) => pool.query(text, params);

/** Transação: tudo ou nada. */
export async function tx(fn) {
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    const r = await fn(c);
    await c.query("COMMIT");
    return r;
  } catch (e) {
    await c.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}

/** Aplica db/*.sql em ordem, uma vez cada (registrado em point_analytics.migracoes). */
export async function migrar() {
  const dir = fileURLToPath(new URL("../db/", import.meta.url));
  await q(`CREATE SCHEMA IF NOT EXISTS point_analytics;
           CREATE TABLE IF NOT EXISTS point_analytics.migracoes (arquivo text PRIMARY KEY, aplicado_em timestamptz NOT NULL DEFAULT now())`);
  const feitos = new Set((await q("SELECT arquivo FROM point_analytics.migracoes")).rows.map((r) => r.arquivo));
  for (const arq of (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort()) {
    if (feitos.has(arq)) continue;
    const sql = await readFile(join(dir, arq), "utf8");
    await tx(async (c) => {
      await c.query(sql);
      await c.query("INSERT INTO point_analytics.migracoes (arquivo) VALUES ($1)", [arq]);
    });
    console.log(`Banco: aplicado ${arq}`);
  }
}
