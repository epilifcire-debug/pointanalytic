// Teste do leitor com textos de relatórios reais: node --experimental-strip-types scripts/testar-parser.ts arquivo.txt...
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { parseRelatorio, tipoDoLote } from "../src/lib/parser.ts";
import { ordenarLotes } from "../src/lib/calc.ts";

assert.equal(tipoDoLote("1º LOTE CAMAROTE AJU SAB MEIA.", "INGRESSO"), "MEIA");
assert.equal(tipoDoLote("1º COMBO BLOCO DO TOMATE + ENSAIO (25/07) ARENA", "COMBO"), "COMBO");
assert.equal(tipoDoLote("INGRESSO BLACK FRIDAY NONA NA PRAIA", "BLACK FRIDAY"), "BLACK FRIDAY");

assert.deepEqual(ordenarLotes(["2° LOTE OPEN BEER MEIA", "1° LOTE OPEN BEER MEIA", "LOTE PROMOCIONAL OPEN BEER MEIA", "3º LOTE OPEN BEER MEIA"].map((lote) => ({ lote }))).map((l) => l.lote),
  ["LOTE PROMOCIONAL OPEN BEER MEIA", "1° LOTE OPEN BEER MEIA", "2° LOTE OPEN BEER MEIA", "3º LOTE OPEN BEER MEIA"]);

// cabeçalho do navegador com ano de 2 dígitos no meio da seção de vendedores não pode virar "Vendas por Evento"
{
  const r = parseRelatorio(["Vendas por Usuário (PDV/Web)", "👤 A", "Forma Valor (R$)", "PIX 60,00", "Subtotal: 60,00",
    "https://adm.pointdoingresso.com.br/Reports/GerarRelatorioEventosDetalhados 3/6", "17/12/26, 20:23 Point Do Ingresso Admin - Vendas por Evento sem Cortesias",
    "👤 B", "Forma Valor (R$)", "PIX 40,00", "Subtotal: 40,00", "Total Geral: R$ 100,00"].join("\n"));
  assert.deepEqual(r.pagamentos.map((p) => p.vendedor), ["A", "B"]);
  assert.equal(r.financial_total, 100);
  assert.equal(r.report_generated_at, "2026-12-17T20:23:00-03:00");
}

for (const f of process.argv.slice(2)) {
  const r = parseRelatorio(readFileSync(f, "utf8"));
  console.log(`\n== ${f}`);
  console.log(`período ${r.period_start} a ${r.period_end} | gerado ${r.report_generated_at}`);
  console.log(`eventos ${r.eventos.length} | linhas ${r.vendas.length} | qtd ${r.total_quantity} | eventos R$ ${r.event_total} | financeiro R$ ${r.financial_total} | consolidado R$ ${r.total_amount}`);
  console.log(`vendedores ${new Set(r.pagamentos.map((p) => p.vendedor)).size}: ${[...new Set(r.pagamentos.map((p) => p.vendedor))].join("; ")}`);
  console.log(`tipos: ${[...new Set(r.vendas.map((v) => v.tipo))].join(", ")} | formas: ${[...new Set(r.pagamentos.map((p) => p.forma))].join(", ")}`);
  console.log(r.avisos.length ? "AVISOS:\n  " + r.avisos.join("\n  ") : "sem avisos: todos os subtotais e totais batem");
}
