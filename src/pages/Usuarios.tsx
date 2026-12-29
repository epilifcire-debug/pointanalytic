import { useCallback, useEffect, useState } from "react";
import { KeyRound, Pencil, Plus, ShieldOff } from "lucide-react";
import { api } from "@api";
import { useMe } from "../lib/session";
import { mensagemErro } from "../lib/format";
import { PAPEIS, type Papel, type UsuarioRow } from "../lib/types";
import { Btn, Confirm, Field, IconBtn, Panel, useToast } from "../components/ui";
import { Cabecalho, Estado } from "../components/Blocos";

const DESCR: Record<Papel, string> = {
  master: "Tudo, inclusive usuários e reabrir dias fechados.",
  financeiro: "Importa, confere, fecha o dia e vê os valores por vendedor.",
  rh: "Cadastra vendedores e classifica nomes novos. Não vê valores financeiros.",
  leitura: "Só consulta dashboards de vendas e histórico.",
};
type Form = { id?: string; nome: string; login: string; senha: string; papel: Papel; ativo: boolean; soSenha?: boolean };

export default function Usuarios() {
  const me = useMe();
  const toast = useToast();
  const [rows, setRows] = useState<UsuarioRow[] | null>(null);
  const [erro, setErro] = useState("");
  const [form, setForm] = useState<Form | null>(null);
  const [ferr, setFerr] = useState("");
  const [loading, setLoading] = useState(false);

  const [cadastrados, setCadastrados] = useState<string[]>([]);
  const [zerar, setZerar] = useState<UsuarioRow | null>(null);
  const carregar = useCallback(() => {
    api.usuarios().then(setRows).catch((e) => setErro(mensagemErro(e)));
    api.duasEtapas().then((r) => setCadastrados(r.cadastrados)).catch(() => {});
  }, []);
  useEffect(carregar, [carregar]);

  async function salvar() {
    if (!form) return;
    setFerr("");
    if (!form.soSenha && form.nome.trim().length < 2) return setFerr("Informe o nome.");
    if (!form.id && form.login.trim().length < 2) return setFerr("Informe o usuário ou e-mail de login.");
    if ((!form.id || form.soSenha) && form.senha.length < 8) return setFerr("A senha precisa ter pelo menos 8 caracteres.");
    setLoading(true);
    try {
      if (form.soSenha) await api.trocarSenha(form.id!, form.senha);
      else if (form.id) await api.editarUsuario(form.id, form.nome, form.papel, form.ativo);
      else await api.criarUsuario(form.nome, form.login, form.senha, form.papel);
      toast(form.soSenha ? "Senha redefinida." : form.id ? "Usuário atualizado." : "Usuário criado.");
      setForm(null); carregar();
    } catch (e) { setFerr(mensagemErro(e)); } finally { setLoading(false); }
  }

  return (
    <>
      <Cabecalho titulo="Usuários" texto="Quem entra no Point Analytics e o que cada um pode fazer."
        acoes={<button className="btn btn-primary" onClick={() => setForm({ nome: "", login: "", senha: "", papel: "leitura", ativo: true })}><Plus size={16} /> Novo usuário</button>} />
      <Estado dados={rows} erro={erro} rotulo="Carregando usuários…" onRetry={carregar}>
        {(lista) => (
          <section className="card"><div className="tabela-wrap"><table className="tabela">
            <thead><tr><th>Nome</th><th>Login</th><th>Perfil</th><th>Situação</th><th><span className="sr-only">Ações</span></th></tr></thead>
            <tbody>{lista.map((u) => (
              <tr key={u.id} className={u.ativo ? "" : "inativo"}>
                <td>{u.nome}{u.id === me.id && <span className="tag">você</span>}</td>
                <td>{u.login}</td>
                <td>{PAPEIS[u.papel]}{u.papel === "master" && <span className="tag">{cadastrados.includes(u.id) ? "duas etapas" : "sem duas etapas"}</span>}</td>
                <td><span className={`status ${u.ativo ? "ok" : "neutro"}`}>{u.ativo ? "Ativo" : "Inativo"}</span></td>
                <td className="acoes">
                  <IconBtn label={`Editar ${u.nome}`} onClick={() => setForm({ id: u.id, nome: u.nome, login: u.login, senha: "", papel: u.papel, ativo: u.ativo })}><Pencil size={18} /></IconBtn>
                  <IconBtn label={`Redefinir senha de ${u.nome}`} onClick={() => setForm({ id: u.id, nome: u.nome, login: u.login, senha: "", papel: u.papel, ativo: u.ativo, soSenha: true })}><KeyRound size={18} /></IconBtn>
                  {u.id !== me.id && cadastrados.includes(u.id) && <IconBtn label={`Zerar duas etapas de ${u.nome}`} danger onClick={() => setZerar(u)}><ShieldOff size={18} /></IconBtn>}
                </td>
              </tr>
            ))}</tbody>
          </table></div></section>
        )}
      </Estado>
      {zerar && <Confirm title={`Zerar duas etapas de ${zerar.nome}?`}
        text="Use quando a pessoa perdeu o celular e os códigos de reserva. Ela sai de todos os aparelhos e cadastra o celular de novo no próximo login."
        action="Zerar" onClose={() => setZerar(null)}
        onConfirm={async () => { try { await api.zerarDuasEtapas(zerar.id); toast("Duas etapas zeradas."); carregar(); } catch (e) { toast(mensagemErro(e)); } }} />}
      {form && (
        <Panel title={form.soSenha ? `Nova senha para ${form.nome}` : form.id ? "Editar usuário" : "Novo usuário"} onClose={() => { setForm(null); setFerr(""); }}
          footer={<><button className="btn" onClick={() => setForm(null)}>Cancelar</button><Btn className="btn btn-primary" loading={loading} onClick={salvar}>Salvar</Btn></>}>
          {ferr && <div className="login-err" role="alert">{ferr}</div>}
          {!form.soSenha && <Field label="Nome" req htmlFor="un"><input id="un" className="input" value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} /></Field>}
          {!form.id && <Field label="Usuário ou e-mail" req htmlFor="ul" hint="Sem @ vira um nome de usuário. E-mail é opcional e não precisa confirmar.">
            <input id="ul" className="input" autoCapitalize="none" value={form.login} onChange={(e) => setForm({ ...form, login: e.target.value })} /></Field>}
          {(!form.id || form.soSenha) && <Field label="Senha" req htmlFor="us" hint="Mínimo de 8 caracteres. Passe para a pessoa e peça para trocar no perfil.">
            <input id="us" className="input" type="text" autoComplete="new-password" value={form.senha} onChange={(e) => setForm({ ...form, senha: e.target.value })} /></Field>}
          {!form.soSenha && (
            <fieldset className="papeis"><legend>Perfil de acesso</legend>
              {(Object.keys(PAPEIS) as Papel[]).map((p) => (
                <label key={p} className={`papel ${form.papel === p ? "on" : ""}`}>
                  <input type="radio" name="papel" checked={form.papel === p} onChange={() => setForm({ ...form, papel: p })} />
                  <span><b>{PAPEIS[p]}</b><small>{DESCR[p]}</small></span>
                </label>
              ))}
            </fieldset>
          )}
          {form.id && !form.soSenha && <label className="check"><input type="checkbox" checked={form.ativo} disabled={form.id === me.id} onChange={(e) => setForm({ ...form, ativo: e.target.checked })} /> Acesso ativo</label>}
        </Panel>
      )}
    </>
  );
}
