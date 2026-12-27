import { useCallback, useEffect, useState } from "react";
import { Download, Trash2 } from "lucide-react";
import { api } from "@api";
import { pode, useMe } from "../lib/session";
import { brl, dataBR, dataHoraBR, hojeISO, mensagemErro, qtd, somaDias } from "../lib/format";
import { OPERACOES, type Importacao } from "../lib/types";
import { Confirm, IconBtn, useToast } from "../components/ui";
import { Cabecalho, Estado } from "../components/Blocos";

export default function Historico() {
  const me = useMe();
  const toast = useToast();
  const [ini, setIni] = useState(somaDias(hojeISO(), -60));
  const [fim, setFim] = useState(hojeISO());
  const [op, setOp] = useState("");
  const [val, setVal] = useState("");
  const [rows, setRows] = useState<Importacao[] | null>(null);
  const [erro, setErro] = useState("");
  const [excluir, setExcluir] = useState<Importacao | null>(null);

  const carregar = useCallback(() => {
    setRows(null); setErro("");
    api.importacoes(ini, fim).then(setRows).catch((e) => setErro(mensagemErro(e)));
  }, [ini, fim]);
  useEffect(carregar, [carregar]);

  const visiveis = rows?.filter((r) => (!op || r.operacao === op) && (!val || r.validation_status === val)) ?? null;

  return (
    <>
      <Cabecalho titulo="Histórico de relatórios" texto="Tudo o que foi importado, com o resultado da conferência de cada PDF." />
      <section className="filtros">
        <div className="f-periodo">
          <label className="f-campo"><span>De</span><input type="date" value={ini} max={fim} onChange={(e) => e.target.value && setIni(e.target.value)} /></label>
          <label className="f-campo"><span>Até</span><input type="date" value={fim} min={ini} onChange={(e) => e.target.value && setFim(e.target.value)} /></label>
        </div>
        <div className="f-dims">
          <label className={`f-campo ${op ? "ativo" : ""}`}><span>Operação</span>
            <select value={op} onChange={(e) => setOp(e.target.value)}><option value="">Todas</option>{OPERACOES.map((o) => <option key={o.id} value={o.id}>{o.nome}</option>)}</select></label>
          <label className={`f-campo ${val ? "ativo" : ""}`}><span>Validação</span>
            <select value={val} onChange={(e) => setVal(e.target.value)}><option value="">Todas</option><option value="ok">Confere</option><option value="divergente">Com divergência</option></select></label>
        </div>
      </section>
      <Estado dados={visiveis} erro={erro} rotulo="Carregando histórico…" onRetry={carregar}
        vazio={<div className="card empty"><h3>Nenhum relatório neste período</h3><p>Os PDFs importados aparecem aqui com a data, os totais e a conferência.</p></div>}>
        {(lista) => (
          <section className="card"><div className="tabela-wrap"><table className="tabela">
            <thead><tr><th>Período</th><th>Operação</th><th>Arquivo</th><th className="r">Ingressos</th><th className="r">Eventos</th><th className="r">Financeiro</th><th className="r">Diferença</th><th>Validação</th><th><span className="sr-only">Ações</span></th></tr></thead>
            <tbody>{lista.map((r) => (
              <tr key={r.id}>
                <td className="nowrap">{r.period_start === r.period_end ? dataBR(r.period_start) : <>{dataBR(r.period_start)} a {dataBR(r.period_end)} <span className="tag">acumulado</span></>}
                  <small className="muted bloco">importado {dataHoraBR(r.imported_at)}</small></td>
                <td>{OPERACOES.find((o) => o.id === r.operacao)?.nome}</td>
                <td className="arquivo" title={r.file_name}>{r.evento && <span className="tag">só {r.evento}</span>} {r.file_name}</td>
                <td className="r num">{qtd(r.total_quantity)}</td>
                <td className="r num">{brl(r.event_total)}</td>
                <td className="r num">{brl(r.financial_total)}</td>
                <td className={`r num ${r.validation_difference ? "txt-erro" : ""}`}>{brl(r.validation_difference)}</td>
                <td><span className={`status ${r.validation_status === "ok" ? "ok" : "erro"}`}>{r.validation_status === "ok" ? "Confere" : "Divergência"}</span></td>
                <td className="acoes">
                  {pode.financeiro(me.papel) && !api.modoDemo && r.tem_pdf && <a className="icon-btn" href={api.linkPdf(r)} target="_blank" rel="noopener" aria-label="Abrir PDF original" data-tip="Abrir PDF original"><Download size={18} /></a>}
                  {pode.excluirImportacao(me.papel) && <IconBtn label="Excluir importação" danger onClick={() => setExcluir(r)}><Trash2 size={18} /></IconBtn>}
                </td>
              </tr>
            ))}</tbody>
          </table></div></section>
        )}
      </Estado>
      {excluir && <Confirm title="Excluir esta importação?"
        text={`Apaga a importação de ${excluir.file_name} e todas as vendas e pagamentos lidos dele. Os dashboards e o fechamento deste dia mudam. Não dá para desfazer; para voltar, importe de novo o PDF que está no Drive.`}
        action="Excluir importação" onClose={() => setExcluir(null)}
        onConfirm={async () => { try { await api.excluirImportacao(excluir); toast("Importação excluída."); carregar(); } catch (e) { toast(mensagemErro(e), "error"); } }} />}
    </>
  );
}
