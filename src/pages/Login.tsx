import { useEffect, useRef, useState, type FormEvent, type MouseEvent } from "react";
import { Eye, EyeOff } from "lucide-react";
import { api } from "@api";
import { mensagemErro } from "../lib/format";
import { transicaoTela, transicaoTroca } from "../lib/transicoes-login";
import { Btn, IconBtn } from "../components/ui";
import { CadastroAutenticador, PassoCodigo } from "../components/DuasEtapas";
import { CodigoOtp, type EstadoOtp } from "../components/CodigoOtp";

// Transição do Point Analytics: persiana (faixas fechando em sequência, como listas de ingressos).
const TIPO = "persiana" as const;
const CORES = { corpo: "#13243b", borda: "#20d7ff" };

export function Login({ aviso, aoEntrar }: { aviso?: string; aoEntrar: () => Promise<void> }) {
  type Modo = "entrar" | "recuperar" | "otp" | "codigo" | "cadastrar";
  const [modo, setModo] = useState<Modo>("entrar");
  const [login, setLogin] = useState("");
  const [senha, setSenha] = useState("");
  const [ver, setVer] = useState(false);
  const [erro, setErro] = useState(aviso ?? "");
  const [loading, setLoading] = useState(false);
  // recuperar senha por código no e-mail
  const [otp, setOtp] = useState("");
  const [estadoOtp, setEstadoOtp] = useState<EstadoOtp>("digitando");
  const [liberado, setLiberado] = useState(false);
  const [nova, setNova] = useState("");
  const [conf, setConf] = useState("");
  const [aviso2, setAviso2] = useState("");
  const card = useRef<HTMLDivElement>(null);
  const focar = useRef(false);

  // a página recarregou no meio da segunda etapa (ex.: voltou do autenticador): continua de onde parou
  useEffect(() => { if (!api.modoDemo) api.etapaAberta().then((e) => e && setModo(e)).catch(() => {}); }, []);

  useEffect(() => {
    if (!focar.current) return;
    focar.current = false;
    card.current?.querySelector<HTMLElement>(modo === "entrar" || modo === "recuperar" ? "#login" : modo === "otp" ? ".otp-input" : "button")?.focus();
  }, [modo]);

  function trocar(proximo: Modo, e?: MouseEvent) {
    if (!card.current) return;
    transicaoTroca(card.current, { tipo: TIPO, origem: e, onMeio: () => {
      focar.current = true; setErro(""); setModo(proximo);
      if (proximo === "otp") { setOtp(""); setEstadoOtp("digitando"); setLiberado(false); setNova(""); setConf(""); }
    } });
  }

  async function pedirCodigo(e?: FormEvent) {
    e?.preventDefault();
    if (!login.trim()) { setErro("Informe seu usuário ou e-mail."); return; }
    setLoading(true); setErro("");
    try { await api.pedirCodigo(login); }
    catch (e2) { setErro(mensagemErro(e2)); setLoading(false); return; }
    setLoading(false);
    setAviso2("Se a conta tiver e-mail cadastrado, o código chega em instantes. Confira também o spam.");
    if (modo !== "otp") trocar("otp"); else { setOtp(""); setEstadoOtp("digitando"); }
  }

  async function digitarOtp(v: string) {
    setOtp(v); setErro("");
    if (estadoOtp === "erro") setEstadoOtp("digitando");
    if (v.length < 6) return;
    setEstadoOtp("conferindo");
    try { await api.verificarCodigo(login, v); setEstadoOtp("ok"); }
    catch (e2) { setEstadoOtp("erro"); setErro(mensagemErro(e2)); setTimeout(() => setOtp(""), 400); }
  }

  async function salvarNova(e: FormEvent) {
    e.preventDefault();
    if (nova.length < 8) { setErro("A senha precisa ter pelo menos 8 caracteres."); return; }
    if (nova !== conf) { setErro("As duas senhas precisam ser iguais."); return; }
    setLoading(true); setErro("");
    try { await api.confirmarCodigo(login, otp, nova); }
    catch (e2) { setErro(mensagemErro(e2)); setLoading(false); return; }
    let etapa;
    try { etapa = await api.entrar(login, nova); }
    catch (e2) { // a senha já foi trocada: volta para entrar com ela, sem prender a pessoa aqui
      setLoading(false); setSenha("");
      transicaoTroca(card.current!, { tipo: TIPO, onMeio: () => { setModo("entrar"); setErro(`Senha criada. ${mensagemErro(e2)}`); } });
      return;
    }
    setLoading(false);
    if (etapa) return trocar(etapa); // Admin Master: ainda passa pelo Google Authenticator
    await abrirPainel();
  }

  async function abrirPainel() {
    // Login certo: a mesma persiana cobre a tela, o painel carrega por baixo e ela recua já no painel.
    await transicaoTela(TIPO, async () => {
      await aoEntrar();
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    }, { cores: CORES });
  }

  async function entrar(e: FormEvent) {
    e.preventDefault();
    setErro("");
    if (!login.trim() || !senha) { setErro("Informe seu usuário ou e-mail e a senha."); return; }
    setLoading(true);
    let etapa;
    try { etapa = await api.entrar(login, senha); }
    catch (e2) { setErro(mensagemErro(e2)); setLoading(false); return; }
    setLoading(false);
    if (etapa) { setSenha(""); return trocar(etapa); } // admin: falta o código do autenticador (ou cadastrar o celular)
    await abrirPainel();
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
          ) : modo === "codigo" ? (
            <PassoCodigo aoEntrar={abrirPainel} aoVoltar={() => trocar("entrar")} />
          ) : modo === "cadastrar" ? (
            <>
              <h1>Proteja sua conta</h1>
              <p className="lead">O Admin Master entra com senha e com o código do Google Authenticator. Cadastre o seu celular agora: leva um minuto.</p>
              <CadastroAutenticador aoFim={abrirPainel} />
              <p className="login-foot"><button type="button" className="login-link" onClick={() => trocar("entrar")}>Voltar para entrar</button></p>
            </>
          ) : modo === "otp" ? (
            <>
              <h1>{liberado ? "Crie a senha nova" : "Digite o código"}</h1>
              <p className="lead">{liberado ? "Mínimo de 8 caracteres. Depois de salvar você já entra." : aviso2 || "Enviamos 6 números para o e-mail da conta."}</p>
              {erro && <div className="login-err" role="alert">{erro}</div>}
              {!liberado ? (
                <>
                  <CodigoOtp valor={otp} onChange={digitarOtp} estado={estadoOtp} onFimOk={() => { setLiberado(true); setErro(""); }} />
                  <p className="login-foot otp-acoes">
                    <button type="button" className="login-link" disabled={loading} onClick={() => pedirCodigo()}>Reenviar código</button>
                    <button type="button" className="login-link" onClick={(e) => trocar("entrar", e)}>Voltar para entrar</button>
                  </p>
                </>
              ) : (
                <form className="otp-libera" onSubmit={salvarNova} noValidate>
                  <div className="field">
                    <label htmlFor="nova">Senha nova</label>
                    <input id="nova" className="input" type="password" autoComplete="new-password" autoFocus value={nova} onChange={(e) => { setNova(e.target.value); setErro(""); }} />
                  </div>
                  <div className="field">
                    <label htmlFor="conf">Repita a senha nova</label>
                    <input id="conf" className="input" type="password" autoComplete="new-password" value={conf} onChange={(e) => { setConf(e.target.value); setErro(""); }} />
                  </div>
                  <Btn type="submit" className="btn btn-primary btn-block" loading={loading}>Salvar e entrar</Btn>
                  <p className="login-foot"><button type="button" className="login-link" onClick={(e) => trocar("entrar", e)}>Voltar para entrar</button></p>
                </form>
              )}
            </>
          ) : (
            <>
              <h1>Recuperar senha</h1>
              <p className="lead">Informe seu usuário ou e-mail. Se a conta tiver e-mail cadastrado, mandamos um código de 6 números para criar a senha nova.</p>
              <form onSubmit={pedirCodigo} noValidate>
                {erro && <div className="login-err" role="alert">{erro}</div>}
                <div className="field">
                  <label htmlFor="login">Usuário ou e-mail</label>
                  <input id="login" className="input" autoComplete="username" autoCapitalize="none" spellCheck={false}
                    value={login} onChange={(e) => { setLogin(e.target.value); setErro(""); }} />
                </div>
                <Btn type="submit" className="btn btn-primary btn-block" loading={loading}>Enviar código</Btn>
              </form>
              <p className="login-foot">Sem e-mail na conta? O Admin Master gera uma senha provisória em Usuários.</p>
              <p className="login-foot"><button type="button" className="login-link" onClick={(e) => trocar("entrar", e)}>Voltar para entrar</button></p>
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
