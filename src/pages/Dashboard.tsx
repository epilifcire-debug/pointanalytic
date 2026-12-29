import type { CSSProperties } from "react";
import { useVendas } from "../lib/filtros";
import { agrupar, soma } from "../lib/calc";
import { brl, dataBR, pct, qtd } from "../lib/format";
import { FiltrosBar } from "../components/Filtros";
import { Barras, Cabecalho, Estado, NumeroRola } from "../components/Blocos";

export function Dashboard() {
  const v = useVendas();
  const periodo = v.f.ini === v.f.fim ? dataBR(v.f.ini) : `${dataBR(v.f.ini)} a ${dataBR(v.f.fim)}`;
  return (
    <>
      <Cabecalho titulo="Dashboard do dia" texto={`Vendas de ${periodo}, só de relatórios diários importados.`} />
      <FiltrosBar {...v} />
      <Estado dados={v.rows} erro={v.erro} rotulo="Carregando vendas…" onRetry={v.recarregar}>
        {(rows) => {
          const total = soma(rows.map((r) => r.total));
          const ingressos = soma(rows.map((r) => r.quantidade));
          const eventos = agrupar(rows, (r) => r.evento, (r) => r.quantidade, (r) => r.total);
          const porQtd = [...eventos].sort((a, b) => b.qtd - a.qtd)[0];
          const dias = agrupar(rows, (r) => r.data, (r) => r.quantidade, (r) => r.total).sort((a, b) => a.chave.localeCompare(b.chave));
          const melhorDia = [...dias].sort((a, b) => b.valor - a.valor)[0];
          const tipos = agrupar(rows, (r) => r.tipo ?? "SEM TIPO", (r) => r.quantidade, (r) => r.total);
          const maxDia = Math.max(...dias.map((d) => d.valor), 1);
          return (
            <>
              <section className="ticket kpis" aria-label="Resumo">
                <div className="kpi"><span>Total vendido</span><strong className="num"><NumeroRola texto={brl(total)} /></strong></div>
                <div className="picote v" aria-hidden />
                <div className="kpi"><span>Ingressos</span><strong className="num"><NumeroRola texto={qtd(ingressos)} /></strong><small>ticket médio {brl(ingressos ? total / ingressos : 0)}</small></div>
                <div className="picote v" aria-hidden />
                <div className="kpi"><span>Eventos com venda</span><strong className="num"><NumeroRola texto={String(eventos.length)} /></strong></div>
                <div className="picote v" aria-hidden />
                <div className="kpi"><span>Mais vendido (qtd)</span><strong className="kpi-nome">{porQtd.chave}</strong><small className="num">{qtd(porQtd.qtd)} ingressos</small></div>
              </section>

              <div className="grid-2">
                <section className="card">
                  <h2>Desempenho por evento</h2>
                  <Barras itens={eventos.slice(0, 8)} total={total} />
                </section>
                <section className="card">
                  <h2>O que os números mostram</h2>
                  <ul className="insights">
                    {dias.length > 1 && <li><b>{dataBR(melhorDia.chave)}</b> teve a maior receita do período: {brl(melhorDia.valor)}.</li>}
                    <li><b>{eventos[0].chave}</b> lidera em valor, com {pct(eventos[0].valor / total)} do total.</li>
                    <li><b>{tipos[0].chave}</b> é o tipo que mais faturou: {brl(tipos[0].valor)} em {qtd(tipos[0].qtd)} ingressos.</li>
                  </ul>
                </section>
              </div>

              {dias.length > 1 && (
                <section className="card">
                  <h2>Vendas por dia</h2>
                  <div className="colunas" role="img" aria-label={`Receita diária, maior dia ${dataBR(melhorDia.chave)}`}>
                    {dias.map((d, n) => (
                      <div key={d.chave} className="col" title={`${dataBR(d.chave)}: ${brl(d.valor)}`}>
                        <span className="col-fill" style={{ transform: `scaleY(${d.valor / maxDia})`, "--i": n } as CSSProperties} />
                        <small>{d.chave.slice(8)}</small>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              <section className="card">
                <h2>Resumo por evento</h2>
                <div className="tabela-wrap">
                  <table className="tabela">
                    <thead><tr><th>Evento</th><th className="r">Ingressos</th><th className="r">Valor</th><th className="r">Participação</th></tr></thead>
                    <tbody>{eventos.map((e) => (
                      <tr key={e.chave}><td>{e.chave}</td><td className="r num">{qtd(e.qtd)}</td><td className="r num">{brl(e.valor)}</td><td className="r num">{pct(e.valor / total)}</td></tr>
                    ))}</tbody>
                  </table>
                </div>
              </section>
            </>
          );
        }}
      </Estado>
    </>
  );
}
