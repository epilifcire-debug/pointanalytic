import { useState, type FormEvent } from "react";
import { Eye, EyeOff } from "lucide-react";
import { api } from "@api";
import { mensagemErro } from "../lib/format";
import { Btn, IconBtn } from "../components/ui";

export function Login({ aviso }: { aviso?: string }) {
  const [login, setLogin] = useState("");
  const [senha, setSenha] = useState("");
  const [ver, setVer] = useState(false);
  const [erro, setErro] = useState(aviso ?? "");
  const [loading, setLoading] = useState(false);

  async function entrar(e: FormEvent) {
    e.preventDefault();
    setErro("");
    if (!login.trim() || !senha) { setErro("Informe seu usuário ou e-mail e a senha."); return; }
    setLoading(true);
    try { await api.entrar(login, senha); } catch (e2) { setErro(mensagemErro(e2)); } finally { setLoading(false); }
  }

  return (
    <main className="login">
      <div className="ticket login-ticket">
        <div className="ticket-corpo">
          <img className="login-logo" src={`${import.meta.env.BASE_URL}logo.png`} alt="" width={56} height={56} />
          <h1>Point Analytics</h1>
          <p className="lead">Vendas, conferência e fechamento do Point do Ingresso.</p>
          <form onSubmit={entrar} noValidate>
            {erro && <div className="login-err" role="alert">{erro}</div>}
            <div className="field">
              <label htmlFor="login">Usuário ou e-mail</label>
              <input id="login" className="input" autoComplete="username" autoCapitalize="none" spellCheck={false}
                value={login} onChange={(e) => { setLogin(e.target.value); setErro(""); }} />
            </div>
            <div className="field">
              <label htmlFor="senha">Senha</label>
              <div className="input-icon">
                <input id="senha" className="input" type={ver ? "text" : "password"} autoComplete="current-password"
                  value={senha} onChange={(e) => { setSenha(e.target.value); setErro(""); }} />
                <span className="trail"><IconBtn label={ver ? "Ocultar senha" : "Mostrar senha"} onClick={() => setVer(!ver)}>
                  {ver ? <EyeOff size={20} /> : <Eye size={20} />}</IconBtn></span>
              </div>
            </div>
            <Btn type="submit" className="btn btn-primary btn-block" loading={loading}>Entrar</Btn>
          </form>
          <p className="login-foot">Esqueceu a senha? O Admin Master redefine em Usuários.</p>
          {api.modoDemo && <p className="login-foot">Preview: qualquer usuário e senha entram como Admin Master.</p>}
        </div>
        <div className="picote" aria-hidden />
        <div className="ticket-canhoto login-canhoto">
          <a href="https://www.efcsys.com" target="_blank" rel="noreferrer">by: efcsys</a>
          <small>v{__APP_VERSION__}</small>
        </div>
      </div>
    </main>
  );
}
