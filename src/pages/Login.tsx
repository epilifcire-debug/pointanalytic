import { useEffect, useRef, useState, type FormEvent, type MouseEvent } from "react";
import { Eye, EyeOff } from "lucide-react";
import { api } from "@api";
import { mensagemErro } from "../lib/format";
import { transicaoTela, transicaoTroca } from "../lib/transicoes-login";
import { Btn, IconBtn } from "../components/ui";

// Transição do Point Analytics: persiana (faixas fechando em sequência, como listas de ingressos).
const TIPO = "persiana" as const;
const CORES = { corpo: "#13243b", borda: "#20d7ff" };

export function Login({ aviso, aoEntrar }: { aviso?: string; aoEntrar: () => Promise<void> }) {
  const [modo, setModo] = useState<"entrar" | "recuperar">("entrar");
  const [login, setLogin] = useState("");
  const [senha, setSenha] = useState("");
  const [ver, setVer] = useState(false);
  const [erro, setErro] = useState(aviso ?? "");
  const [loading, setLoading] = useState(false);
  const card = useRef<HTMLDivElement>(null);
  const focar = useRef(false);

  useEffect(() => {
    if (!focar.current) return;
    focar.current = false;
    card.current?.querySelector<HTMLElement>(modo === "entrar" ? "#login" : "button")?.focus();
  }, [modo]);

  function trocar(proximo: "entrar" | "recuperar", e: MouseEvent) {
    if (!card.current) return;
    transicaoTroca(card.current, { tipo: TIPO, origem: e, onMeio: () => { focar.current = true; setErro(""); setModo(proximo); } });
  }

  async function entrar(e: FormEvent) {
    e.preventDefault();
    setErro("");
    if (!login.trim() || !senha) { setErro("Informe seu usuário ou e-mail e a senha."); return; }
    setLoading(true);
    try { await api.entrar(login, senha); }
    catch (e2) { setErro(mensagemErro(e2)); setLoading(false); return; }
    // Login certo: a mesma persiana cobre a tela, o painel carrega por baixo e ela recua já no painel.
    await transicaoTela(TIPO, async () => {
      await aoEntrar();
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    }, { cores: CORES });
  }

  return (
    <main className="login">
      <div className="ticket login-ticket">
        <div className="ticket-corpo login-card" ref={card}>
          <img className="login-logo" src={`${import.meta.env.BASE_URL}logo.png`} alt="" width={56} height={56} />
          {modo === "entrar" ? (
            <>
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
              <p className="login-foot"><button type="button" className="login-link" onClick={(e) => trocar("recuperar", e)}>Esqueceu a senha?</button></p>
              {api.modoDemo && <p className="login-foot">Preview: qualquer usuário e senha entram como Admin Master.</p>}
            </>
          ) : (
            <>
              <h1>Recuperar senha</h1>
              <p className="lead">Quem redefine a senha é o Admin Master, em Usuários. Peça uma senha nova a ele e, depois de entrar, troque por uma sua em Perfil.</p>
              <button type="button" className="btn btn-block" onClick={(e) => trocar("entrar", e)}>Voltar para entrar</button>
            </>
          )}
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
