import { useCallback, useEffect, useState } from "react";
import { Lock, Pencil, Plus, X } from "lucide-react";
import { api } from "@api";
import { brl, dataBR, mensagemErro } from "../lib/format";
import type { Grupo, Pendente, Vendedor } from "../lib/types";
import { Btn, ErrorBox, Field, IconBtn, Panel, useToast } from "../components/ui";
import { Cabecalho, Carregando } from "../components/Blocos";

type Form = { id?: string; name: string; group_code: string; active: boolean; classificar?: string };

export default function Vendedores() {
  const toast = useToast();
  const [vs, setVs] = useState<Vendedor[] | null>(null);
  const [grupos, setGrupos] = useState<Grupo[]>([]);
  const [pend, setPend] = useState<Pendente[]>([]);
  const [erro, setErro] = useState("");
  const [form, setForm] = useState<Form | null>(null);
  const [escolha, setEscolha] = useState<Record<string, string>>({});
  const [ocupado, setOcupado] = useState("");

  const carregar = useCallback(async () => {
    try {
      const [v, g, p] = await Promise.all([api.vendedores(), api.grupos(), api.nomesPendentes()]);
      setVs(v); setGrupos(g); setPend(p); setErro("");
    } catch (e) { setErro(mensagemErro(e)); }
  }, []);
  useEffect(() => { carregar(); }, [carregar]);

  const vincular = async (nome: string, sellerId: string) => {
    setOcupado(nome);
    try { await api.classificarNome(nome, sellerId); toast(`"${nome}" vinculado. Os próximos relatórios já reconhecem.`); await carregar(); }
    catch (e) { toast(mensagemErro(e), "error"); } finally { setOcupado(""); }
  };

  if (erro) return <><Cabecalho titulo="Vendedores e PDVs" /><ErrorBox msg={erro} onRetry={carregar} /></>;
  if (!vs) return <><Cabecalho titulo="Vendedores e PDVs" /><Carregando rotulo="Carregando vendedores…" /></>;

  const ativos = vs.filter((v) => v.active);
  const doGrupo = (code: string) => vs.filter((v) => v.group_code === code);

  return (
    <>
      <Cabecalho titulo="Vendedores e PDVs" texto="Grupos do fechamento. Nome novo nunca é classificado sozinho: vincule ou cadastre abaixo."
        acoes={<button className="btn btn-primary" onClick={() => setForm({ name: "", group_code: "PDV_EXTERNOS", active: true })}><Plus size={16} /> Novo vendedor</button>} />

      {pend.length > 0 && (
        <section className="card pendentes">
          <h2>{pend.length} nome(s) novo(s) nos relatórios</h2>
          <ul>{pend.map((p) => (
            <li key={p.nome}>
              <div><b>{p.nome}</b><small className="muted bloco">{p.ocorrencias} lançamento(s) · {brl(p.valor)} · último em {dataBR(p.ultima_data)}</small></div>
              <label className="sr-only" htmlFor={`v-${p.nome}`}>Vincular {p.nome} a</label>
              <select id={`v-${p.nome}`} className="input" value={escolha[p.nome] ?? ""} onChange={(e) => setEscolha({ ...escolha, [p.nome]: e.target.value })}>
                <option value="">É apelido de…</option>
                {grupos.map((g) => <optgroup key={g.code} label={g.name}>{ativos.filter((v) => v.group_code === g.code).map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</optgroup>)}
              </select>
              <Btn className="btn" disabled={!escolha[p.nome]} loading={ocupado === p.nome} onClick={() => vincular(p.nome, escolha[p.nome])}>Vincular</Btn>
              <button className="btn btn-ghost" onClick={() => setForm({ name: p.nome, group_code: "PDV_EXTERNOS", active: true, classificar: p.nome })}>Cadastrar novo</button>
            </li>
          ))}</ul>
        </section>
      )}

      {grupos.map((g) => (
        <section key={g.code} className="card">
          <h2>{g.name} <span className="muted">({doGrupo(g.code).length})</span></h2>
          {doGrupo(g.code).length === 0 ? <p className="muted">Ninguém neste grupo ainda. PDVs externos entram conforme aparecem nos relatórios.</p> : (
            <ul className="vend-lista">{doGrupo(g.code).map((v) => (
              <li key={v.id} className={v.active ? "" : "inativo"}>
                <div className="vend-nome"><b>{v.name}</b>{!v.active && <span className="tag">inativo</span>}{v.fixo && <span className="tag">canal fixo</span>}</div>
                <div className="aliases">{v.aliases.map((a) => <span key={a.id} className="alias">{a.alias}</span>)}</div>
                {v.fixo ? <span className="icon-btn" data-tip="Canal fixo do sistema" aria-label="Canal fixo do sistema"><Lock size={16} /></span>
                  : <IconBtn label={`Editar ${v.name}`} onClick={() => setForm({ id: v.id, name: v.name, group_code: v.group_code, active: v.active })}><Pencil size={18} /></IconBtn>}
              </li>
            ))}</ul>
          )}
        </section>
      ))}

      {form && <VendedorPanel form={form} grupos={grupos} vendedor={vs.find((v) => v.id === form.id)}
        onClose={() => { setForm(null); carregar(); }} onSaved={async () => { setForm(null); await carregar(); }} />}
    </>
  );
}

function VendedorPanel({ form, grupos, vendedor, onClose, onSaved }: {
  form: Form; grupos: Grupo[]; vendedor?: Vendedor; onClose: () => void; onSaved: () => Promise<void>;
}) {
  const toast = useToast();
  const [f, setF] = useState(form);
  const [alias, setAlias] = useState("");
  const [aliases, setAliases] = useState(vendedor?.aliases ?? []);
  const [erro, setErro] = useState("");
  const [loading, setLoading] = useState(false);

  async function salvar() {
    if (f.name.trim().length < 2) return setErro("Informe o nome como deve aparecer no fechamento.");
    setLoading(true); setErro("");
    try {
      const id = await api.salvarVendedor({ id: f.id, name: f.name, group_code: f.group_code, active: f.active });
      if (f.classificar) await api.classificarNome(f.classificar, id);
      toast(f.id ? "Vendedor atualizado." : "Vendedor cadastrado.");
      await onSaved();
    } catch (e) { setErro(mensagemErro(e)); } finally { setLoading(false); }
  }
  async function addAlias() {
    if (!vendedor || !alias.trim()) return;
    try { const id = await api.adicionarAlias(vendedor.id, alias); setAliases([...aliases, { id, alias: alias.trim() }]); setAlias(""); }
    catch (e) { toast(mensagemErro(e), "error"); }
  }
  async function rmAlias(id: string) {
    try { await api.removerAlias(id); setAliases(aliases.filter((a) => a.id !== id)); } catch (e) { toast(mensagemErro(e), "error"); }
  }

  return (
    <Panel title={f.id ? "Editar vendedor" : "Novo vendedor"} onClose={onClose}
      footer={<><button className="btn" onClick={onClose}>Cancelar</button><Btn className="btn btn-primary" loading={loading} onClick={salvar}>Salvar</Btn></>}>
      {f.classificar && <p className="nota">Os lançamentos de "{f.classificar}" vão para este vendedor.</p>}
      <Field label="Nome" req htmlFor="vn" error={erro}><input id="vn" className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
      <Field label="Grupo" htmlFor="vg"><select id="vg" className="input" value={f.group_code} onChange={(e) => setF({ ...f, group_code: e.target.value })}>
        {grupos.filter((g) => g.code !== "VENDAS_WEB").map((g) => <option key={g.code} value={g.code}>{g.name}</option>)}</select></Field>
      <label className="check"><input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /> Ativo</label>
      {vendedor && (
        <div className="field">
          <label htmlFor="va">Apelidos (como o nome aparece nos PDFs)</label>
          <div className="aliases">{aliases.map((a) => <span key={a.id} className="alias">{a.alias}
            <button type="button" aria-label={`Remover ${a.alias}`} onClick={() => rmAlias(a.id)}><X size={14} /></button></span>)}</div>
          <div className="linha-add"><input id="va" className="input" value={alias} placeholder="Ex.: LEILANE - PRECAJU" onChange={(e) => setAlias(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addAlias())} />
            <button type="button" className="btn" onClick={addAlias}>Adicionar</button></div>
        </div>
      )}
    </Panel>
  );
}
