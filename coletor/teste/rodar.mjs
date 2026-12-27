// Teste de ponta a ponta do coletor contra o admin falso.
//   CHROME_PATH=... node teste/rodar.mjs            → só coleta (sem enviar)
//   + PA_URL/PA_LOGIN/PA_SENHA de um Point Analytics local → coleta e envia
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { criar, EVENTOS, SHOWS } from "./admin-falso.mjs";

const admin = criar({ diaSemVendas: "15/04/2026" });
const url = await admin.ouvir();
const pasta = fs.mkdtempSync(path.join(os.tmpdir(), "coletor-"));
Object.assign(process.env, { ADMIN_URL: url, ADMIN_USER: "eric", ADMIN_PASS: "segredo", ADMIN_YEAR: "2026", PASTA_RELATORIOS: pasta, PAUSA_ENTRE_DIAS_MS: "0" });
const enviar = !!process.env.PA_URL;
const { executar, caminhoPdf, caminhoPdfEvento } = await import("../coletor.mjs");
const extra = enviar ? [] : ["--sem-envio"];

let r = await executar(["historico", "2026-04-13", "2026-04-15", "--sem-eventos", ...extra]);
assert.deepEqual(r.erros, [], "não deveria ter erros");
assert.equal(r.gerados, 6, "3 dias × 2 operações");
for (const d of ["2026-04-13", "2026-04-14", "2026-04-15"]) for (const op of ["PRECAJU", "SHOWS"]) assert.ok(fs.existsSync(caminhoPdf(op, d)), `${op} ${d}`);
assert.ok(caminhoPdf("PRECAJU", "2026-04-13").includes(path.join("PRECAJU", "2026", "04-abril")), "pasta por mês");
assert.ok(admin.st.relatorios.every((x) => !x.cortesia), "sempre sem cortesia");
assert.ok(admin.st.relatorios.every((x) => x.periodo[0] === x.periodo[1]), "um dia por relatório");
assert.equal(admin.st.relatorios.find((x) => x.periodo[0] === "13/04/2026" && x.ids.length === 15)?.ids.length, 15, "15 eventos do Pré-Caju");
const shows = admin.st.relatorios.filter((x) => x.ids.length !== 15);
assert.ok(shows.length === 3 && shows.every((x) => x.ids.map((i) => EVENTOS[i]).sort().join("|") === [...SHOWS].sort().join("|")), "Shows = todos menos Pré-Caju e evento teste");
if (enviar) { assert.equal(r.enviados, 4); assert.equal(r.semVendas, 2, "15/04 sem vendas nas duas operações"); }
console.log("✔ coleta: 6 PDFs, sem cortesia, um dia cada, pasta por mês" + (enviar ? ", 4 enviados e 2 sem vendas" : ""));

// rodar de novo não gera nem duplica
const antes = admin.st.relatorios.length;
r = await executar(["historico", "2026-04-13", "2026-04-15", "--sem-eventos", ...extra]);
assert.equal(r.gerados, 0); assert.equal(r.existentes, 6); assert.equal(admin.st.relatorios.length, antes, "não abriu o admin de novo");
if (enviar) assert.equal(r.jaImportados, 4);
console.log("✔ segunda rodada: nada gerado de novo" + (enviar ? ", nada duplicado no app" : ""));

// --forcar gera de novo; o app recusa o dia repetido (PDF diferente, mesmo dia)
if (enviar) {
  r = await executar(["historico", "2026-04-13", "2026-04-13", "--op=SHOWS", "--forcar", "--sem-eventos"]);
  assert.equal(r.gerados, 1); assert.equal(r.jaImportados, 1); assert.deepEqual(r.erros, []);
  console.log("✔ --forcar: PDF novo do mesmo dia não duplica no app");
}

// relatório por evento: um por evento com venda, a partir do geral que já está na pasta
const antesEv = admin.st.relatorios.length;
const umDia = ["historico", "2026-04-13", "2026-04-13", "--op=SHOWS", ...extra];
r = await executar(umDia);
assert.deepEqual(r.erros, []);
assert.equal(r.gerados, 0, "o geral já existia"); assert.equal(r.eventos.gerados, 3, "3 shows com venda");
const novos = admin.st.relatorios.slice(antesEv);
assert.ok(novos.length === 3 && novos.every((x) => x.ids.length === 1 && !x.cortesia), "um evento por relatório, sem cortesia");
for (const ev of SHOWS) assert.ok(fs.existsSync(caminhoPdfEvento("SHOWS", "2026-04-13", ev)), ev);
if (enviar) assert.equal(r.eventos.enviados, 3);
r = await executar(umDia);
assert.equal(r.eventos.gerados, 0); assert.equal(r.eventos.existentes, 3);
if (enviar) assert.equal(r.eventos.jaImportados, 3);
r = await executar(["historico", "2026-04-15", "2026-04-15", "--op=SHOWS", ...extra]);
assert.equal(r.eventos.gerados, 0, "dia sem vendas não gera por evento");
console.log("✔ por evento: 3 PDFs de um evento só, sem repetir na segunda rodada" + (enviar ? ", enviados uma vez" : ""));

// evento que não existe no admin vira erro claro e não derruba os outros dias
process.env.EVENTOS_JSON = "teste/eventos-errado.json";
fs.writeFileSync(path.join(import.meta.dirname, "eventos-errado.json"), JSON.stringify({ SHOWS: ["EVENTO QUE NAO EXISTE"] }));
const m = await import("../coletor.mjs?errado");
r = await m.executar(["historico", "2026-04-20", "2026-04-21", "--sem-envio"]);
assert.equal(r.erros.length, 2); assert.match(r.erros[0], /não encontrado/);
fs.rmSync(path.join(import.meta.dirname, "eventos-errado.json"));
console.log("✔ evento errado: erro claro por dia, segue para o próximo");

admin.srv.close();
fs.rmSync(pasta, { recursive: true, force: true });
console.log("TUDO OK");
