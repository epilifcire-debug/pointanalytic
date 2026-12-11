// Teste do leitor com textos de relatórios reais: node --experimental-strip-types scripts/testar-parser.ts arquivo.txt...
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { parseRelatorio, tipoDoLote } from "../src/lib/parser.ts";

assert.equal(tipoDoLote("1º LOTE CAMAROTE AJU SAB MEIA.", "INGRESSO"), "MEIA");
assert.equal(tipoDoLote("1º COMBO BLOCO DO TOMATE + ENSAIO (25/07) ARENA", "COMBO"), "COMBO");
assert.equal(tipoDoLote("INGRESSO BLACK FRIDAY NONA NA PRAIA", "BLACK FRIDAY"), "BLACK FRIDAY");

for (const f of process.argv.slice(2)) {
  const r = parseRelatorio(readFileSync(f, "utf8"));
  console.log(`\n== ${f}`);
  console.log(`período ${r.period_start} a ${r.period_end} | gerado ${r.report_generated_at}`);
  console.log(`eventos ${r.eventos.length} | linhas ${r.vendas.length} | qtd ${r.total_quantity} | eventos R$ ${r.event_total} | financeiro R$ ${r.financial_total} | consolidado R$ ${r.total_amount}`);
  console.log(`vendedores ${new Set(r.pagamentos.map((p) => p.vendedor)).size}: ${[...new Set(r.pagamentos.map((p) => p.vendedor))].join("; ")}`);
  console.log(`tipos: ${[...new Set(r.vendas.map((v) => v.tipo))].join(", ")} | formas: ${[...new Set(r.pagamentos.map((p) => p.forma))].join(", ")}`);
  console.log(r.avisos.length ? "AVISOS:\n  " + r.avisos.join("\n  ") : "sem avisos: todos os subtotais e totais batem");
}
