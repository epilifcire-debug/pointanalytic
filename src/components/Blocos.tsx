import type { CSSProperties, ReactNode } from "react";
import { Link } from "react-router-dom";
import { ErrorBox, useDelayed } from "./ui";
import { brl, pct, qtd } from "../lib/format";

export function Cabecalho({ titulo, texto, acoes }: { titulo: string; texto?: string; acoes?: ReactNode }) {
  return (
    <div className="page-head">
      <div><h1>{titulo}</h1>{texto && <p>{texto}</p>}</div>
      {acoes && <div className="page-acoes">{acoes}</div>}
    </div>
  );
}

/** Esqueleto em forma de ingresso (corpo, picote e canhoto); só aparece se demorar mais de 150ms. */
export function Carregando({ linhas = 5, rotulo }: { linhas?: number; rotulo: string }) {
  const mostrar = useDelayed(true, 150);
  return (
    <div className="ticket esqueleto" aria-busy="true">
      <span className="sr-only">{rotulo}</span>
      {mostrar && <div aria-hidden>
        <div className="esqueleto-corpo">{Array.from({ length: linhas }).map((_, i) => (
          <div key={i} className="skeleton" style={{ height: 18, margin: "14px 0", width: `${55 + ((i * 17) % 40)}%` }} />))}</div>
        <div className="picote" />
        <div className="esqueleto-canhoto"><div className="skeleton" style={{ height: 14, width: 90 }} /><div className="skeleton" style={{ height: 14, width: 48 }} /></div>
      </div>}
    </div>
  );
}

/** Número que rola até o valor (fita de dígitos, só CSS). O texto inteiro fica para leitor de tela. */
export function NumeroRola({ texto }: { texto: string }) {
  return (
    <span className="rola" key={texto}>
      <span className="sr-only">{texto}</span>
      <span aria-hidden>{[...texto].map((c, i) => /\d/.test(c)
        ? <span key={i} className="rola-dig"><span className="rola-fita" style={{ "--d": c, "--i": i } as CSSProperties}>{"0123456789".split("").map((n) => <span key={n}>{n}</span>)}</span></span>
        : <span key={i}>{c}</span>)}</span>
    </span>
  );
}

export function SemDados({ texto }: { texto?: string }) {
  return (
    <div className="card empty">
      <h3>Nenhuma venda neste recorte</h3>
      <p>{texto ?? "Mude o período ou limpe os filtros. Se o dia ainda não foi importado, o relatório entra pela tela Importar."}</p>
      <Link className="btn" to="/historico">Ver relatórios importados</Link>
    </div>
  );
}

/** Envolve um bloco que depende de dados: carregando → erro → vazio → conteúdo. */
export function Estado<T>({ dados, erro, rotulo, onRetry, vazio, children }: {
  dados: T[] | null; erro: string; rotulo: string; onRetry?: () => void; vazio?: ReactNode; children: (d: T[]) => ReactNode;
}) {
  if (erro) return <ErrorBox msg={erro} onRetry={onRetry} />;
  if (!dados) return <Carregando rotulo={rotulo} />;
  if (!dados.length) return <>{vazio ?? <SemDados />}</>;
  return <>{children(dados)}</>;
}

export function Barras({ itens, total }: { itens: { chave: string; qtd: number; valor: number }[]; total: number }) {
  const max = Math.max(...itens.map((i) => i.valor), 1);
  return (
    <ul className="barras">
      {itens.map((i, n) => (
        <li key={i.chave}>
          <span className="b-nome" title={i.chave}>{i.chave}</span>
          <span className="b-trilho" aria-hidden><span className="b-fill" style={{ transform: `scaleX(${i.valor / max})`, "--i": n } as CSSProperties} /></span>
          <span className="b-valor num">{brl(i.valor)}</span>
          <span className="b-meta num">{qtd(i.qtd)} ingr. · {pct(total ? i.valor / total : 0)}</span>
        </li>
      ))}
    </ul>
  );
}
