import { Download } from "lucide-react";
import { useVendas } from "../lib/filtros";
import { agrupar, ordenarLotes, soma } from "../lib/calc";
import { baixarCsv } from "../lib/csv";
import { brl, qtd } from "../lib/format";
import { FiltrosBar } from "../components/Filtros";
import { Cabecalho, Estado } from "../components/Blocos";
import type { VendaRow } from "../lib/types";

const k = (r: VendaRow) => `${r.evento}|${r.setor}|${r.categoria}|${r.lote}|${r.valor_unitario}`;

export default function Lotes() {
  const v = useVendas();
  return (
    <>
      <Cabecalho titulo="Lotes e categorias" texto="Evento → setor/tag → categoria → lote. Use o filtro Categoria = COMBO para ver só os combos." />
      <FiltrosBar {...v} />
      <Estado dados={v.rows} erro={v.erro} rotulo="Carregando lotes…" onRetry={v.recarregar}>
        {(rows) => {
          const lotes = agrupar(rows, k, (r) => r.quantidade, (r) => r.total).map((g) => {
            const [evento, setor, categoria, lote, vu] = g.chave.split("|");
            return { evento, setor, categoria, lote, vu: vu === "null" ? null : Number(vu), qtd: g.qtd, valor: g.valor };
          });
          const eventos = agrupar(rows, (r) => r.evento, (r) => r.quantidade, (r) => r.total);
          return (
            <>
              <div className="page-acoes" style={{ marginBottom: 12 }}>
                <button className="btn" onClick={() => baixarCsv(`lotes-${v.f.ini}-${v.f.fim}`, ["Evento", "Setor/tag", "Categoria", "Lote", "Valor unitário", "Ingressos", "Total"],
                  lotes.map((l) => [l.evento, l.setor, l.categoria, l.lote, l.vu, l.qtd, l.valor]))}><Download size={16} /> Exportar CSV</button>
              </div>
              {eventos.map((e, i) => {
                const doEv = lotes.filter((l) => l.evento === e.chave);
                const grupos = agrupar(doEv, (l) => `${l.setor}|${l.categoria}`, (l) => l.qtd, (l) => l.valor);
                return (
                  <details key={e.chave} className="card evento-det" open={i === 0}>
                    <summary><span className="ev-nome">{e.chave}</span><span className="num">{qtd(e.qtd)} ingr.</span><b className="num">{brl(e.valor)}</b></summary>
                    {grupos.map((g) => {
                      const [setor, categoria] = g.chave.split("|");
                      const ls = ordenarLotes(doEv.filter((l) => `${l.setor}|${l.categoria}` === g.chave).sort((a, b) => b.valor - a.valor));
                      return (
                        <div key={g.chave} className="tabela-wrap">
                          <table className="tabela">
                            <caption><span className="tag">{setor}</span> {categoria}</caption>
                            <thead><tr><th>Lote</th><th className="r">Valor unit.</th><th className="r">Qtd</th><th className="r">Total</th></tr></thead>
                            <tbody>{ls.map((l) => <tr key={`${l.lote}-${l.vu}`}><td>{l.lote}</td><td className="r num">{brl(l.vu)}</td><td className="r num">{qtd(l.qtd)}</td><td className="r num">{brl(l.valor)}</td></tr>)}</tbody>
                            <tfoot><tr><td>Subtotal {categoria}</td><td /><td className="r num">{qtd(soma(ls.map((l) => l.qtd)))}</td><td className="r num">{brl(soma(ls.map((l) => l.valor)))}</td></tr></tfoot>
                          </table>
                        </div>
                      );
                    })}
                  </details>
                );
              })}
            </>
          );
        }}
      </Estado>
    </>
  );
}
