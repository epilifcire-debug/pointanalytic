import { useState, type FormEvent } from "react";
import { api } from "@api";
import { mensagemErro } from "../lib/format";
import { Btn } from "../components/ui";

/** Entrou com a senha provisória do Admin Master: cria a própria senha antes de usar o app. */
export function CriarSenha({ nome, aoSalvar }: { nome: string; aoSalvar: () => Promise<void> }) {
  const [senha, setSenha] = useState("");
  const [conf, setConf] = useState("");
  const [erro, setErro] = useState("");
  const [loading, setLoading] = useState(false);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (senha.length < 8) return setErro("A senha precisa ter pelo menos 8 caracteres.");
    if (senha !== conf) return setErro("As duas senhas precisam ser iguais.");
    setLoading(true); setErro("");
    try { await api.trocarMinhaSenha(senha); await aoSalvar(); }
    catch (e2) { setErro(mensagemErro(e2)); setLoading(false); }
  }

  return (
    <main className="login">
      <div className="ticket login-ticket">
        <form className="ticket-corpo login-card" onSubmit={salvar} noValidate>
          <img className="login-logo" src={`${import.meta.env.BASE_URL}logo.png`} alt="" width={56} height={56} />
          <h1>Crie a sua senha</h1>
          <p className="lead">Olá, {nome.split(" ")[0]}. Você entrou com uma senha provisória. Crie uma sua para continuar.</p>
          {erro && <div className="login-err" role="alert">{erro}</div>}
          <div className="field">
            <label htmlFor="ns">Senha nova</label>
            <input id="ns" className="input" type="password" autoComplete="new-password" autoFocus value={senha} onChange={(e) => { setSenha(e.target.value); setErro(""); }} />
          </div>
          <div className="field">
            <label htmlFor="cs">Repita a senha nova</label>
            <input id="cs" className="input" type="password" autoComplete="new-password" value={conf} onChange={(e) => { setConf(e.target.value); setErro(""); }} />
          </div>
          <Btn type="submit" className="btn btn-primary btn-block" loading={loading}>Salvar e continuar</Btn>
          <p className="login-foot"><button type="button" className="login-link" onClick={() => api.sair()}>Sair</button></p>
        </form>
        <div className="picote" aria-hidden />
        <div className="ticket-canhoto login-canhoto">
          <a href="https://www.efcsys.com" target="_blank" rel="noreferrer">by: efcsys</a>
          <small>v{__APP_VERSION__}</small>
        </div>
      </div>
    </main>
  );
}
