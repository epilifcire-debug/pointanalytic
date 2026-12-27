import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, CheckCircle2, FileUp } from "lucide-react";
import { api } from "@api";
import { parseRelatorio, type Relatorio } from "../lib/parser";
import { centavos, soma } from "../lib/calc";
import { brl, dataBR, dataHoraBR, mensagemErro, qtd } from "../lib/format";
import { OPERACOES, type Operacao } from "../lib/types";
import { Btn, ErrorBox, useToast } from "../components/ui";
import { Cabecalho } from "../components/Blocos";

type Lido = { arquivo: File; sha: string; texto: string; rel: Relatorio; op: Operacao };
const MAX = 20 * 1024 * 1024;
const PRECAJU = /BLOCO|CAMAROTE AJU|PR[EÉ][\s-]?CAJU|COMBO BL/i;

export default function Importar() {
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [estado, setEstado] = useState<"livre" | "lendo" | "pronto" | "enviando" | "feito">("livre");
  const [erro, setErro] = useState("");
  const [lido, setLido] = useState<Lido | null>(null);
  const [arrastando, setArrastando] = useState(false);

  async function ler(arquivo: File) {
    setErro(""); setLido(null);
    if (arquivo.type !== "application/pdf" && !/\.pdf$/i.test(arquivo.name)) { setErro("Escolha um arquivo PDF."); return; }
    // relatório por evento (coletor: relatorio-AAAA-MM-DD--evento.pdf) importado aqui viraria o geral do dia
    if (/\d{4}-\d{2}-\d{2}--/.test(arquivo.name)) { setErro("Este é um relatório por evento do coletor. Aqui só entra o relatório geral do dia; o coletor envia os por evento sozinho."); return; }
    if (arquivo.size > MAX) { setErro("O PDF passa de 20 MB. Gere o relatório de um dia por vez."); return; }
    setEstado("lendo");
    try {
      const dados = await arquivo.arrayBuffer();
      const { textoDoPdf, sha256 } = await import("../lib/pdfTexto"); // leitor pesado só carrega aqui
      const [texto, sha] = await Promise.all([textoDoPdf(dados.slice(0)), sha256(dados)]);
      if (texto.replace(/\s/g, "").length < 50)
        throw new Error("Este PDF não tem texto para ler: foi salvo como imagem (ex.: Microsoft Print to PDF). Use o PDF do coletor ou \"Salvar como PDF\" do navegador.");
      const rel = parseRelatorio(texto);
      if (!rel.vendas.length && !rel.pagamentos.length)
        throw new Error("Não reconheci o relatório \"Vendas por Evento sem Cortesias\" neste PDF. Confira se é o Múltiplos Eventos Detalhado.");
      setLido({ arquivo, sha, texto, rel, op: rel.vendas.some((v) => PRECAJU.test(v.evento)) ? "PRECAJU" : "SHOWS" });
      setEstado("pronto");
    } catch (e) { setErro(mensagemErro(e)); setEstado("livre"); }
  }

  async function importar() {
    if (!lido) return;
    setEstado("enviando");
    try {
      await api.importar(lido.arquivo, lido.sha, lido.rel, lido.op, lido.texto);
      setEstado("feito"); toast("Relatório importado.");
    } catch (e) { setErro(mensagemErro(e)); setEstado("pronto"); }
  }

  const r = lido?.rel;
  const diario = r?.period_start && r.period_start === r.period_end;
  const dif = r && r.financial_total != null && r.event_total != null ? r.financial_total - r.event_total : null;
  const vendedores = r ? [...new Set(r.pagamentos.map((p) => p.vendedor))] : [];

  return (
    <>
      <Cabecalho titulo="Importar relatório" texto="PDF do Point do Ingresso: Vendas → Múltiplos Eventos Detalhado, de um dia." />

      {estado !== "feito" && (
        <label className={`drop card ${arrastando ? "on" : ""}`}
          onDragOver={(e) => { e.preventDefault(); setArrastando(true); }} onDragLeave={() => setArrastando(false)}
          onDrop={(e) => { e.preventDefault(); setArrastando(false); const a = e.dataTransfer.files[0]; if (a) ler(a); }}>
          <FileUp size={28} aria-hidden />
          <b>{estado === "lendo" ? "Lendo o PDF…" : lido ? lido.arquivo.name : "Escolher PDF ou arrastar aqui"}</b>
          <span className="muted">O app guarda só os dados lidos; o PDF fica na pasta do Drive. Nada é gravado antes de você confirmar.</span>
          <input ref={input} type="file" accept="application/pdf,.pdf" className="sr-only" disabled={estado === "lendo" || estado === "enviando"}
            onChange={(e) => { const a = e.target.files?.[0]; if (a) ler(a); e.target.value = ""; }} />
        </label>
      )}

      {erro && <ErrorBox msg={erro} />}

      {r && lido && estado !== "feito" && (
        <>
          <section className="card">
            <div className="card-head"><h2>O que encontrei</h2>
              <div className="segmentado" role="radiogroup" aria-label="Operação">
                {OPERACOES.map((o) => <button key={o.id} type="button" role="radio" aria-checked={lido.op === o.id} className={lido.op === o.id ? "on" : ""}
                  onClick={() => setLido({ ...lido, op: o.id })}>{o.nome}</button>)}
              </div>
            </div>
            <dl className="resumo-import">
              <div><dt>Período</dt><dd>{r.period_start ? `${dataBR(r.period_start)} a ${dataBR(r.period_end)}` : "não encontrado"}</dd></div>
              <div><dt>Gerado em</dt><dd>{dataHoraBR(r.report_generated_at)}</dd></div>
              <div><dt>Eventos</dt><dd className="num">{r.eventos.length} ({r.vendas.length} lotes)</dd></div>
              <div><dt>Ingressos</dt><dd className="num">{qtd(r.total_quantity ?? soma(r.vendas.map((v) => v.quantidade)))}</dd></div>
              <div><dt>Total dos eventos</dt><dd className="num">{brl(r.event_total)}</dd></div>
              <div><dt>Total financeiro</dt><dd className="num">{brl(r.financial_total)}</dd></div>
              <div><dt>Vendedores / canais</dt><dd className="num">{vendedores.length}</dd></div>
              <div><dt>Formas de pagamento</dt><dd>{[...new Set(r.pagamentos.map((p) => p.forma))].join(", ")}</dd></div>
            </dl>
            {!diario && <p className="nota"><AlertTriangle size={16} /> Relatório de vários dias. Ele fica guardado no histórico, mas não entra no dashboard diário nem no fechamento, para não contar o acumulado como venda de um dia só.</p>}
            {dif != null && (centavos(dif) === 0
              ? <p className="nota ok"><CheckCircle2 size={16} /> Eventos e financeiro batem.</p>
              : <p className="nota erro"><AlertTriangle size={16} /><span>Financeiro − eventos = {brl(dif)}. Vai aparecer como divergência.</span></p>)}
            {r.avisos.length > 0 && (
              <div className="nota erro"><AlertTriangle size={16} /><div><b>{r.avisos.length} conferência(s) de subtotal não bateram:</b>
                <ul>{r.avisos.slice(0, 8).map((a) => <li key={a}>{a}</li>)}</ul>{r.avisos.length > 8 && <span>e mais {r.avisos.length - 8}.</span>}</div></div>
            )}
          </section>

          <section className="card">
            <h2>Eventos no relatório</h2>
            <div className="tabela-wrap"><table className="tabela">
              <thead><tr><th>Evento</th><th className="r">Ingressos</th><th className="r">Total</th></tr></thead>
              <tbody>{r.eventos.map((e) => <tr key={e.nome}><td>{e.nome}</td><td className="r num">{qtd(e.quantidade)}</td><td className="r num">{brl(e.total)}</td></tr>)}</tbody>
            </table></div>
          </section>

          <div className="barra-acao">
            <button className="btn" onClick={() => { setLido(null); setEstado("livre"); setErro(""); }}>Escolher outro</button>
            <Btn className="btn btn-primary" loading={estado === "enviando"} onClick={importar}>
              Importar como {OPERACOES.find((o) => o.id === lido.op)!.nome}</Btn>
          </div>
        </>
      )}

      {estado === "feito" && r && (
        <section className="card empty">
          <CheckCircle2 size={32} className="ok" aria-hidden />
          <h3>Relatório importado</h3>
          <p>{r.period_start === r.period_end ? `Dia ${dataBR(r.period_start)}` : `Período ${dataBR(r.period_start)} a ${dataBR(r.period_end)}`}, {r.eventos.length} evento(s).</p>
          <div className="page-acoes">
            {diario && <Link className="btn btn-primary" to={`/fechamento?data=${r.period_start}&op=${lido!.op}`}>Ir para o fechamento</Link>}
            <button className="btn" onClick={() => { setLido(null); setEstado("livre"); }}>Importar outro</button>
          </div>
        </section>
      )}
    </>
  );
}
