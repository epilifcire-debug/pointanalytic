import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { AlertTriangle, CheckCircle2, Download, Lock, Unlock } from "lucide-react";
import { api } from "@api";
import { pode, useMe } from "../lib/session";
import { FORMAS, montar, porEvento, somarFormas, useDiaOperacao, useFechamento, usePorEvento } from "../lib/fechamento";
import { centavos, soma } from "../lib/calc";
import { baixarCsv } from "../lib/csv";
import { brl, dataBR, dataHoraBR, mensagemErro } from "../lib/format";
import { OPERACOES, type PagamentoEventoRow } from "../lib/types";
import { Btn, Confirm, ErrorBox, useToast } from "../components/ui";
import { Cabecalho, Carregando, NumeroRola } from "../components/Blocos";

export function SeletorDia({ data, op, set }: ReturnType<typeof useDiaOperacao>) {
  return (
    <div className="filtros filtros-dia">
      <label className="f-campo"><span>Dia</span><input type="date" value={data} onChange={(e) => e.target.value && set({ data: e.target.value })} /></label>
      <div className="segmentado" role="radiogroup" aria-label="Operação">
        {OPERACOES.map((o) => (
          <button key={o.id} type="button" role="radio" aria-checked={op === o.id} className={op === o.id ? "on" : ""} onClick={() => set({ op: o.id })}>{o.nome}</button>
        ))}
      </div>
    </div>
  );
}

/** Valor de cada evento no dia e quanto cada vendedor vendeu em cada um (relatórios por evento do coletor). */
function PorEvento({ pe, erro, recarregar, d }: { pe: PagamentoEventoRow[] | null; erro: string; recarregar: () => void; d: NonNullable<ReturnType<typeof useFechamento>["d"]> }) {
  if (erro) return <section className="card"><h2>Por evento</h2><ErrorBox msg={erro} onRetry={recarregar} /></section>;
  if (!pe) return <Carregando rotulo="Carregando vendas por evento…" linhas={3} />;
  const r = porEvento(pe, d.pag, d.eventos);
  const comDif = r.linhas.filter((l) => centavos(l.total) !== centavos(l.geral));
  return (
    <section className="card">
      <h2>Por evento</h2>
      <div className="ticket formas" aria-label="Total de cada evento no dia">
        {d.eventos.map((e) => <div key={e.nome} className="kpi"><span>{e.nome}</span><strong className="num">{brl(e.total)}</strong></div>)}
      </div>
      {!pe.length ? <p className="nota"><AlertTriangle size={16} /><span>Os relatórios por evento deste dia ainda não chegaram. O coletor gera um por evento depois do relatório geral.</span></p> : (
        <>
          <div className="tabela-wrap"><table className="tabela">
            <thead><tr><th>Vendedor / canal</th>{r.eventos.map((e) => <th key={e} className="r">{e}</th>)}<th className="r">Total</th></tr></thead>
            <tbody>{r.linhas.map((l) => {
              const dif = centavos(l.total) !== centavos(l.geral);
              return (
                <tr key={l.chave}>
                  <td>{l.nome}</td>
                  {r.eventos.map((e) => <td key={e} className="r num">{l.porEvento[e] ? brl(l.porEvento[e]) : "—"}</td>)}
                  <td className={`r num b ${dif ? "txt-erro" : ""}`} title={dif ? `No relatório geral: ${brl(l.geral)}` : undefined}>{brl(l.total)}</td>
                </tr>
              );
            })}</tbody>
            <tfoot><tr className="subtotal"><td>Total</td>{r.eventos.map((e) => <td key={e} className="r num">{brl(r.totalPorEvento[e])}</td>)}
              <td className="r num">{brl(soma(Object.values(r.totalPorEvento)))}</td></tr></tfoot>
          </table></div>
          <h3 className="sub-tabela">Formas de pagamento por evento</h3>
          <div className="tabela-wrap"><table className="tabela">
            <thead><tr><th>Forma</th>{r.eventos.map((e) => <th key={e} className="r">{e}</th>)}<th className="r">Total</th></tr></thead>
            <tbody>{FORMAS.filter((x) => r.eventos.some((e) => r.formasPorEvento[e][x.id])).map((x) => (
              <tr key={x.id}>
                <td>{x.nome}</td>
                {r.eventos.map((e) => <td key={e} className="r num">{r.formasPorEvento[e][x.id] ? brl(r.formasPorEvento[e][x.id]) : "—"}</td>)}
                <td className="r num b">{brl(soma(r.eventos.map((e) => r.formasPorEvento[e][x.id])))}</td>
              </tr>
            ))}</tbody>
          </table></div>
          {r.faltando.length > 0 && <p className="nota"><AlertTriangle size={16} /><span>Falta o relatório por evento de: {r.faltando.join(", ")}. Os valores desse evento não aparecem na tabela.</span></p>}
          {!r.faltando.length && comDif.length > 0 && <p className="nota"><AlertTriangle size={16} /><span>{comDif.map((l) => `${l.nome}: ${brl(l.total)} nos eventos, ${brl(l.geral)} no geral`).join(" · ")}.</span></p>}
          {!r.faltando.length && !comDif.length && <p className="nota ok"><CheckCircle2 size={16} /><span>A soma dos eventos confere com o relatório geral, vendedor por vendedor.</span></p>}
        </>
      )}
    </section>
  );
}

export default function Fechamento() {
  const me = useMe();
  const toast = useToast();
  const dia = useDiaOperacao();
  const { d, erro, recarregar } = useFechamento(dia.data, dia.op);
  const porEv = usePorEvento(dia.data, dia.op);
  const [sp, setSp] = useSearchParams();
  const eventosComRelatorio = [...new Set((porEv.pe ?? []).map((p) => p.evento))];
  // evento escolhido (?ev=): o fechamento usa só o relatório daquele evento
  const evento = eventosComRelatorio.find((e) => e === sp.get("ev")) ?? null;
  const escolherEvento = (e: string | null) => setSp((a) => { const n = new URLSearchParams(a); if (e) n.set("ev", e); else n.delete("ev"); return n; }, { replace: true });
  const [confirmar, setConfirmar] = useState<"fechar" | "reabrir" | null>(null);
  const [acabouDeFechar, setAcabouDeFechar] = useState(false); // o canhoto só rasga na hora de fechar, não ao abrir a tela
  const nomeOp = OPERACOES.find((o) => o.id === dia.op)!.nome;

  const corpo = () => {
    if (erro) return <ErrorBox msg={erro} onRetry={() => recarregar()} />;
    if (!d) return <Carregando rotulo="Carregando fechamento…" linhas={8} />;
    if (!d.pag.length) return (
      <div className="card empty"><h3>Sem dados financeiros para {dataBR(dia.data)} ({nomeOp})</h3>
        <p>Importe o relatório diário desta operação para montar o fechamento.</p>
        {pode.financeiro(me.papel) && <Link className="btn btn-primary" to="/importar">Importar relatório</Link>}</div>
    );

    const pagVista = evento ? porEv.pe!.filter((p) => p.evento === evento).map((p) => ({ ...p, forma_raw: p.forma })) : d.pag;
    const f = montar(pagVista, d.vendedores);
    const totalEventos = evento ? d.eventos.find((e) => e.nome.toUpperCase() === evento.toUpperCase())?.total ?? 0 : d.eventTotal;
    const cols = FORMAS.filter((x) => x.id !== "OUTROS" || f.totais.OUTROS);
    const fechado = d.closing?.status === "fechado";
    const conferidos = new Map(d.checks.filter((c) => c.checked).map((c) => [c.seller_id, c]));
    const dif = f.total - totalEventos;
    const confere = centavos(dif) === 0;
    const somaFormas = soma(cols.map((c) => f.totais[c.id]));
    const consolidadoPdf = evento ? null : d.importacao?.total_amount ?? null;
    const avisos = evento ? [] : d.importacao?.parse_warnings ?? [];
    const grupos = d.grupos.map((g) => ({ g, ls: f.classificados.filter((l) => l.grupo === g.code).sort((a, b) => b.total - a.total) })).filter((x) => x.ls.length);

    const exportar = () => baixarCsv(`fechamento-${dia.op.toLowerCase()}-${dia.data}${evento ? "-" + evento.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").toLowerCase() : ""}`, ["Grupo", "Vendedor / canal", ...cols.map((c) => c.nome), "Total", "Conferido por"],
      [...grupos.flatMap(({ g, ls }) => ls.map((l) => [g.name, l.nome, ...cols.map((c) => l.valores[c.id]), l.total, l.id ? conferidos.get(l.id)?.checked_by_nome ?? "" : ""])),
        ...f.naoClassificados.map((l) => ["Não classificado", l.nome, ...cols.map((c) => l.valores[c.id]), l.total, ""]),
        ["", "TOTAL DO DIA", ...cols.map((c) => f.totais[c.id]), f.total, ""]]);

    return (
      <>
        {eventosComRelatorio.length > 0 && (
          <div className="segmentado seletor-evento" role="radiogroup" aria-label="Evento">
            <button type="button" role="radio" aria-checked={!evento} className={!evento ? "on" : ""} onClick={() => escolherEvento(null)}>Geral</button>
            {eventosComRelatorio.map((e) => (
              <button key={e} type="button" role="radio" aria-checked={evento === e} className={evento === e ? "on" : ""} onClick={() => escolherEvento(e)}>{e.replace(/^[^\p{L}\p{N}]+/u, "")}</button>
            ))}
          </div>
        )}
        <section className="total-topo">
          <div><span>{evento ? `Total de ${evento.replace(/^[^\p{L}\p{N}]+/u, "")}` : "Total do dia"} · {nomeOp}</span><strong className="num"><NumeroRola texto={brl(f.total)} /></strong></div>
          {fechado && !evento && <SeloFechado anima={acabouDeFechar} />}
          <span className={`status ${confere ? "ok" : "erro"}`}>{confere ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
            {confere ? "Fechamento confere" : `Divergência de ${brl(dif)}`}</span>
          <span className="status neutro">{fechado ? <Lock size={16} /> : <Unlock size={16} />}
            {fechado ? `Fechado em ${dataHoraBR(d.closing!.closed_at)}` : `${conferidos.size} conferido(s)`}</span>
          <div className="page-acoes">
            <button className="btn" onClick={exportar}><Download size={16} /> CSV</button>
            {!evento && !fechado && <Btn className="btn btn-primary" onClick={() => setConfirmar("fechar")}><Lock size={16} /> Fechar dia</Btn>}
            {!evento && fechado && pode.reabrir(me.papel) && <Btn className="btn" onClick={() => setConfirmar("reabrir")}><Unlock size={16} /> Reabrir</Btn>}
          </div>
        </section>

        <section className="card">
          <h2>Valores por vendedor</h2>
          <div className="tabela-wrap"><table className="tabela fechamento">
            <thead><tr><th>Vendedor / canal</th>{cols.map((c) => <th key={c.id} className="r">{c.nome}</th>)}<th className="r">Total</th><th><span className="sr-only">Conferido</span></th></tr></thead>
            {grupos.map(({ g, ls }) => {
              const sub = somarFormas(ls);
              return (
                <tbody key={g.code}>
                  <tr className="grupo"><th colSpan={cols.length + 3} scope="colgroup">{g.name}</th></tr>
                  {ls.map((l) => {
                    const c = l.id ? conferidos.get(l.id) : undefined;
                    return (
                      <tr key={l.id ?? l.nome} className={l.semMovimento ? "sem-mov" : ""}>
                        <td>{l.nome}{l.brutos.some((b) => b.trim().toUpperCase() !== l.nome.toUpperCase()) && <small className="bruto"> {l.brutos.join(", ")}</small>}</td>
                        {l.semMovimento ? <td colSpan={cols.length + 1} className="r muted">Sem movimento</td>
                          : <>{cols.map((x) => <td key={x.id} className="r num">{l.valores[x.id] ? brl(l.valores[x.id]) : "—"}</td>)}<td className="r num b">{brl(l.total)}</td></>}
                        <td className="chk">{c && <span title={`Conferido por ${c.checked_by_nome ?? "—"} em ${dataHoraBR(c.checked_at)}`}><CheckCircle2 size={18} aria-label="Conferido" /></span>}</td>
                      </tr>
                    );
                  })}
                  <tr className="subtotal"><td>Subtotal {g.name}</td>{cols.map((x) => <td key={x.id} className="r num">{brl(sub[x.id])}</td>)}<td className="r num">{brl(soma(ls.map((l) => l.total)))}</td><td /></tr>
                </tbody>
              );
            })}
            {f.naoClassificados.length > 0 && (
              <tbody>
                <tr className="grupo alerta"><th colSpan={cols.length + 3} scope="colgroup">Nomes ainda não classificados</th></tr>
                {f.naoClassificados.map((l) => (
                  <tr key={l.nome}><td>{l.nome}</td>{cols.map((x) => <td key={x.id} className="r num">{l.valores[x.id] ? brl(l.valores[x.id]) : "—"}</td>)}<td className="r num b">{brl(l.total)}</td><td /></tr>
                ))}
              </tbody>
            )}
          </table></div>
          {f.naoClassificados.length > 0 && <p className="nota"><AlertTriangle size={16} /><span>{f.naoClassificados.length} nome(s) novo(s) no relatório. {pode.vendedores(me.papel)
            ? <Link to="/admin/vendedores">Classificar em Vendedores</Link> : "Peça ao Admin Master ou RH para classificar."} O valor já entra no total.</span></p>}
        </section>

        {!evento && <PorEvento {...porEv} d={d} />}

        <section className="ticket formas" aria-label="Total por forma de pagamento">
          {cols.map((c) => <div key={c.id} className="kpi"><span>{c.nome}</span><strong className="num">{brl(f.totais[c.id])}</strong></div>)}
          <div className="kpi total"><span>{evento ? "Total do evento" : "Total geral"}</span><strong className="num">{brl(f.total)}</strong></div>
        </section>

        <div className="grid-2">
          <section className="card">
            <h2>Comparações</h2>
            <dl className="comparacao">
              <div><dt>{evento ? "Vendas do evento" : "Total dos eventos"}</dt><dd className="num">{brl(totalEventos)}</dd></div>
              <div><dt>Total financeiro</dt><dd className="num">{brl(f.total)}</dd></div>
              <div className={confere ? "ok" : "erro"}><dt>Diferença (financeiro − eventos)</dt><dd className="num">{brl(dif)}</dd></div>
            </dl>
            <p className={`veredito ${confere ? "ok" : "erro"}`}>{confere ? "FECHAMENTO CONFERE" : "DIVERGÊNCIA ENCONTRADA"}</p>
          </section>
          <section className="card">
            <h2>Validação</h2>
            <ul className="validacao">
              <li className={centavos(somaFormas) === centavos(f.total) ? "ok" : "erro"}>Formas de pagamento somam o total geral ({brl(somaFormas)}).</li>
              {evento && <li className="ok">Valores do relatório só deste evento. O fechamento do dia é feito na visão Geral.</li>}
              {consolidadoPdf != null && <li className={centavos(consolidadoPdf) === centavos(f.total) ? "ok" : "erro"}>Consolidado do PDF: {brl(consolidadoPdf)}.</li>}
              <li className={avisos.length ? "erro" : "ok"}>{avisos.length ? `${avisos.length} subtotal(is) do PDF não bateram na leitura:` : "Todos os subtotais do PDF bateram na leitura."}
                {avisos.length > 0 && <ul>{avisos.map((a) => <li key={a}>{a}</li>)}</ul>}</li>
              {f.naoMapeadas.length > 0 && <li className="erro">Forma de pagamento desconhecida: {f.naoMapeadas.join(", ")}. O valor foi mantido em "Não informada".</li>}
              <li className={f.naoClassificados.length ? "aviso" : "ok"}>{f.naoClassificados.length ? `${f.naoClassificados.length} nome(s) sem classificação.` : "Todos os vendedores reconhecidos."}</li>
            </ul>
          </section>
        </div>

        {confirmar && <Confirm
          title={confirmar === "fechar" ? `Fechar ${dataBR(dia.data)} (${nomeOp})?` : `Reabrir ${dataBR(dia.data)} (${nomeOp})?`}
          text={confirmar === "fechar"
            ? `Os totais são recalculados pelo banco e o dia fica travado para conferência. ${confere ? "O fechamento confere." : `Há divergência de ${brl(dif)}; ela fica registrada.`}`
            : "O dia volta a aceitar conferência. Os totais serão recalculados no próximo fechamento."}
          action={confirmar === "fechar" ? "Fechar dia" : "Reabrir dia"}
          onClose={() => setConfirmar(null)}
          onConfirm={async () => {
            try {
              await (confirmar === "fechar" ? api.fecharDia(dia.data, dia.op) : api.reabrirDia(dia.data, dia.op));
              setAcabouDeFechar(confirmar === "fechar");
              toast(confirmar === "fechar" ? "Dia fechado." : "Dia reaberto."); await recarregar(true);
            } catch (e) { toast(mensagemErro(e), "error"); }
          }} />}
      </>
    );
  };

  return (
    <>
      <Cabecalho titulo="Fechamento do dia" texto="Vendedores e formas de pagamento primeiro; comparação com os eventos no fim." />
      <SeletorDia {...dia} />
      {corpo()}
    </>
  );
}

/** Selo do dia fechado: um canhoto com visto. Ao fechar na hora, o canhoto rasga no picote e o visto se desenha. */
function SeloFechado({ anima }: { anima: boolean }) {
  return (
    <span className={`selo-fechado${anima ? " rasga" : ""}`} role="img" aria-label="Dia fechado">
      <span className="selo-corpo">Dia fechado</span>
      <span className="selo-canhoto"><svg viewBox="0 0 24 24" aria-hidden><path d="M5 12.5l4.5 4.5L19 7.5" /></svg></span>
    </span>
  );
}
