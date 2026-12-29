import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { CheckCircle2, ChevronLeft, ChevronRight, Circle } from "lucide-react";
import { api } from "@api";
import { FORMAS, montar, useDiaOperacao, useFechamento, usePorEvento } from "../lib/fechamento";
import { brl, dataBR, dataHoraBR, mensagemErro } from "../lib/format";
import { OPERACOES } from "../lib/types";
import { Btn, ErrorBox, useToast } from "../components/ui";
import { Cabecalho, Carregando } from "../components/Blocos";
import { SeletorDia } from "./Fechamento";

export default function Financeiro() {
  const toast = useToast();
  const dia = useDiaOperacao();
  const { d, erro, recarregar } = useFechamento(dia.data, dia.op);
  const { pe } = usePorEvento(dia.data, dia.op); // detalhe opcional: se falhar, a conferência segue sem ele
  const [i, setI] = useState(0);
  const [salvando, setSalvando] = useState(false);
  useEffect(() => setI(0), [dia.data, dia.op]);

  const corpo = () => {
    if (erro) return <ErrorBox msg={erro} onRetry={() => recarregar()} />;
    if (!d) return <Carregando rotulo="Carregando conferência…" />;
    const f = montar(d.pag, d.vendedores);
    const ordem = new Map(d.grupos.map((g) => [g.code, g.ordem]));
    const fila = f.classificados.filter((l) => !l.semMovimento)
      .sort((a, b) => (ordem.get(a.grupo!) ?? 9) - (ordem.get(b.grupo!) ?? 9) || b.total - a.total);
    if (!fila.length) return (
      <div className="card empty"><h3>Nada para conferir em {dataBR(dia.data)}</h3>
        <p>{d.pag.length ? "Os nomes deste dia ainda não foram classificados em Vendedores." : "Importe o relatório diário desta operação primeiro."}</p>
        <Link className="btn" to={d.pag.length ? "/admin/vendedores" : "/importar"}>{d.pag.length ? "Ir para Vendedores" : "Importar relatório"}</Link></div>
    );
    const atual = fila[Math.min(i, fila.length - 1)];
    const checks = new Map(d.checks.filter((c) => c.checked).map((c) => [c.seller_id, c]));
    const ck = checks.get(atual.id!);
    const fechado = d.closing?.status === "fechado";
    const grupoNome = d.grupos.find((g) => g.code === atual.grupo)?.name;

    const marcar = async (checked: boolean, avancar: boolean) => {
      setSalvando(true);
      try {
        await api.marcarConferido(dia.data, dia.op, atual.id!, checked);
        await recarregar(true);
        if (avancar) setI((x) => Math.min(x + 1, fila.length - 1));
      } catch (e) { toast(mensagemErro(e), "error"); } finally { setSalvando(false); }
    };

    return (
      <div className="conferencia">
        <section className="card conf-atual" aria-live="polite">
          <div className="conf-topo">
            <span className="muted">{grupoNome} · {Math.min(i, fila.length - 1) + 1} de {fila.length}</span>
            <span className={`status ${ck ? "ok" : "neutro"}`}>{ck ? <CheckCircle2 size={16} /> : <Circle size={16} />}{ck ? "Conferido" : "A conferir"}</span>
          </div>
          <h2 className="conf-nome">{atual.nome}</h2>
          {ck && <span className="carimbo" key={atual.id} aria-hidden>Conferido</span>}
          {atual.brutos.length > 0 && <p className="muted">No PDF: {atual.brutos.join(", ")}</p>}
          <dl className="conf-formas">
            {FORMAS.filter((x) => x.id !== "OUTROS" || atual.valores.OUTROS).map((x) => (
              <div key={x.id}><dt>{x.nome}</dt><dd className="num">{brl(atual.valores[x.id])}</dd></div>
            ))}
            <div className="total"><dt>Total</dt><dd className="num">{brl(atual.total)}</dd></div>
          </dl>
          {(() => {
            const evs = (pe ?? []).filter((p) => (p.seller_id ?? `raw:${p.seller_name_raw.trim().toUpperCase()}`) === (atual.id ?? `raw:${atual.nome.trim().toUpperCase()}`));
            const por = [...new Set(evs.map((p) => p.evento))].map((e) => [e, evs.filter((p) => p.evento === e).reduce((a, p) => a + p.valor, 0)] as const);
            return por.length > 0 && <p className="muted">Por evento: {por.map(([e, v]) => `${e} ${brl(v)}`).join(" · ")}</p>;
          })()}
          {ck && <p className="muted">Conferido por {ck.checked_by_nome ?? "—"} em {dataHoraBR(ck.checked_at)}.</p>}
          {fechado ? <p className="nota">Dia fechado. Para mudar a conferência, o Admin Master reabre no Fechamento.</p> : (
            <div className="conf-acoes">
              <button className="btn" disabled={i === 0} onClick={() => setI(i - 1)}><ChevronLeft size={18} /> Anterior</button>
              {ck ? <Btn className="btn" loading={salvando} onClick={() => marcar(false, false)}>Desmarcar</Btn>
                : <Btn className="btn btn-primary" loading={salvando} onClick={() => marcar(true, true)}>Conferido e próximo</Btn>}
              <button className="btn" disabled={i >= fila.length - 1} onClick={() => setI(i + 1)}>Próximo <ChevronRight size={18} /></button>
            </div>
          )}
        </section>
        <section className="card conf-lista">
          <h2>{checks.size} de {fila.length} conferidos</h2>
          <ol>{fila.map((l, n) => (
            <li key={l.id}><button type="button" className={n === i ? "on" : ""} aria-current={n === i || undefined} onClick={() => setI(n)}>
              {checks.has(l.id!) ? <CheckCircle2 size={16} className="ok" aria-label="Conferido" /> : <Circle size={16} aria-label="A conferir" />}
              <span>{l.nome}</span><span className="num">{brl(l.total)}</span></button></li>
          ))}</ol>
        </section>
      </div>
    );
  };

  return (
    <>
      <Cabecalho titulo="Conferência financeira" texto={`Confira vendedor por vendedor o que cada um registrou em ${OPERACOES.find((o) => o.id === dia.op)!.nome}.`} />
      <SeletorDia {...dia} />
      {corpo()}
    </>
  );
}
