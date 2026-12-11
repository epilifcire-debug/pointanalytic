import { Download } from "lucide-react";
import { useVendas } from "../lib/filtros";
import { agrupar, soma } from "../lib/calc";
import { baixarCsv } from "../lib/csv";
import { brl, pct, qtd } from "../lib/format";
import { FiltrosBar } from "../components/Filtros";
import { Barras, Cabecalho, Estado } from "../components/Blocos";

export default function Tipos() {
  const v = useVendas();
  return (
    <>
      <Cabecalho titulo="Tipos de ingresso" texto="Tipos lidos dos relatórios (meia, inteira, solidária, combo…). Tipo novo aparece aqui sozinho." />
      <FiltrosBar {...v} />
      <Estado dados={v.rows} erro={v.erro} rotulo="Carregando tipos…" onRetry={v.recarregar}>
        {(rows) => {
          const total = soma(rows.map((r) => r.total));
          const tipos = agrupar(rows, (r) => r.tipo ?? "SEM TIPO", (r) => r.quantidade, (r) => r.total);
          const eventos = agrupar(rows, (r) => r.evento, (r) => r.quantidade, (r) => r.total);
          const linhas = eventos.flatMap((e) => {
            const doEvento = rows.filter((r) => r.evento === e.chave);
            return agrupar(doEvento, (r) => r.tipo ?? "SEM TIPO", (r) => r.quantidade, (r) => r.total)
              .map((t) => ({ evento: e.chave, tipo: t.chave, qtd: t.qtd, valor: t.valor, pct: e.valor ? t.valor / e.valor : 0 }));
          });
          return (
            <>
              <section className="card"><h2>Todos os eventos</h2><Barras itens={tipos} total={total} /></section>
              <section className="card">
                <div className="card-head"><h2>Por evento</h2>
                  <button className="btn" onClick={() => baixarCsv(`tipos-${v.f.ini}-${v.f.fim}`, ["Evento", "Tipo", "Ingressos", "Valor", "% do evento"],
                    linhas.map((l) => [l.evento, l.tipo, l.qtd, l.valor, +(l.pct * 100).toFixed(2)]))}><Download size={16} /> Exportar CSV</button></div>
                <div className="tabela-wrap"><table className="tabela">
                  <thead><tr><th>Evento</th><th>Tipo</th><th className="r">Ingressos</th><th className="r">Valor</th><th className="r">% do evento</th></tr></thead>
                  <tbody>{linhas.map((l, i) => (
                    <tr key={`${l.evento}-${l.tipo}`} className={i > 0 && linhas[i - 1].evento === l.evento ? "cont" : ""}>
                      <td>{i > 0 && linhas[i - 1].evento === l.evento ? "" : l.evento}</td><td>{l.tipo}</td>
                      <td className="r num">{qtd(l.qtd)}</td><td className="r num">{brl(l.valor)}</td><td className="r num">{pct(l.pct)}</td></tr>
                  ))}</tbody>
                </table></div>
              </section>
            </>
          );
        }}
      </Estado>
    </>
  );
}
