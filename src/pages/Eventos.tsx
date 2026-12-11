import { Download } from "lucide-react";
import { useVendas } from "../lib/filtros";
import { agrupar, soma } from "../lib/calc";
import { baixarCsv } from "../lib/csv";
import { brl, pct, qtd } from "../lib/format";
import { FiltrosBar } from "../components/Filtros";
import { Barras, Cabecalho, Estado } from "../components/Blocos";

export default function Eventos() {
  const v = useVendas();
  return (
    <>
      <Cabecalho titulo="Vendas por evento" texto="Participação calculada sobre o total do recorte filtrado." />
      <FiltrosBar {...v} />
      <Estado dados={v.rows} erro={v.erro} rotulo="Carregando eventos…" onRetry={v.recarregar}>
        {(rows) => {
          const total = soma(rows.map((r) => r.total));
          const ev = agrupar(rows, (r) => r.evento, (r) => r.quantidade, (r) => r.total);
          const melhorDia = (nome: string) => agrupar(rows.filter((r) => r.evento === nome), (r) => r.data, (r) => r.quantidade, (r) => r.total)[0]?.chave;
          return (
            <>
              <section className="card"><h2>Comparação</h2><Barras itens={ev} total={total} /></section>
              <section className="card">
                <div className="card-head"><h2>Tabela</h2>
                  <button className="btn" onClick={() => baixarCsv(`eventos-${v.f.ini}-${v.f.fim}`, ["Evento", "Ingressos", "Valor", "Participação %", "Ticket médio"],
                    ev.map((e) => [e.chave, e.qtd, e.valor, +(e.valor / total * 100).toFixed(2), e.qtd ? +(e.valor / e.qtd).toFixed(2) : 0]))}>
                    <Download size={16} /> Exportar CSV</button></div>
                <div className="tabela-wrap"><table className="tabela">
                  <thead><tr><th>Evento</th><th className="r">Ingressos</th><th className="r">Valor</th><th className="r">Participação</th><th className="r">Ticket médio</th><th className="r">Melhor dia</th></tr></thead>
                  <tbody>{ev.map((e) => {
                    const d = melhorDia(e.chave);
                    return <tr key={e.chave}><td>{e.chave}</td><td className="r num">{qtd(e.qtd)}</td><td className="r num">{brl(e.valor)}</td>
                      <td className="r num">{pct(e.valor / total)}</td><td className="r num">{brl(e.qtd ? e.valor / e.qtd : 0)}</td>
                      <td className="r num">{d ? d.split("-").reverse().slice(0, 2).join("/") : "—"}</td></tr>;
                  })}</tbody>
                  <tfoot><tr><td>Total</td><td className="r num">{qtd(soma(ev.map((e) => e.qtd)))}</td><td className="r num">{brl(total)}</td><td className="r num">100,0%</td><td /><td /></tr></tfoot>
                </table></div>
              </section>
            </>
          );
        }}
      </Estado>
    </>
  );
}
