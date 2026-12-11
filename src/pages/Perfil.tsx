import { useState, type FormEvent } from "react";
import { LogOut } from "lucide-react";
import { api } from "@api";
import { useMe } from "../lib/session";
import { mensagemErro } from "../lib/format";
import { PAPEIS } from "../lib/types";
import { Btn, Field, useToast } from "../components/ui";
import { Cabecalho } from "../components/Blocos";

export default function Perfil() {
  const me = useMe();
  const toast = useToast();
  const [senha, setSenha] = useState("");
  const [conf, setConf] = useState("");
  const [erro, setErro] = useState("");
  const [loading, setLoading] = useState(false);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (senha.length < 8) return setErro("Use pelo menos 8 caracteres.");
    if (senha !== conf) return setErro("As duas senhas precisam ser iguais.");
    setLoading(true); setErro("");
    try { await api.trocarMinhaSenha(senha); setSenha(""); setConf(""); toast("Senha alterada."); }
    catch (e2) { setErro(mensagemErro(e2)); } finally { setLoading(false); }
  }

  return (
    <>
      <Cabecalho titulo="Meu perfil" />
      <div className="grid-2">
        <section className="card">
          <h2>{me.nome}</h2>
          <dl className="resumo-import">
            <div><dt>Login</dt><dd>{me.login}</dd></div>
            {me.email && me.email !== me.login && <div><dt>E-mail</dt><dd>{me.email}</dd></div>}
            <div><dt>Perfil de acesso</dt><dd>{PAPEIS[me.papel]}</dd></div>
          </dl>
          <button className="btn" onClick={() => api.sair()}><LogOut size={16} /> Sair</button>
        </section>
        <form className="card" onSubmit={salvar} noValidate>
          <h2>Trocar senha</h2>
          <Field label="Nova senha" htmlFor="ns" error={erro && senha.length < 8 ? erro : undefined} hint="Mínimo de 8 caracteres.">
            <input id="ns" className="input" type="password" autoComplete="new-password" value={senha} onChange={(e) => setSenha(e.target.value)} /></Field>
          <Field label="Repita a nova senha" htmlFor="cs" error={erro && senha.length >= 8 ? erro : undefined}>
            <input id="cs" className="input" type="password" autoComplete="new-password" value={conf} onChange={(e) => setConf(e.target.value)} /></Field>
          <Btn type="submit" className="btn btn-primary" loading={loading}>Salvar senha</Btn>
        </form>
      </div>
    </>
  );
}
