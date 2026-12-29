// Duas etapas (Google Authenticator) do Admin Master: passo do código no login, cadastro com QR e códigos de reserva.
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Check, Copy, ExternalLink, ShieldCheck } from "lucide-react";
import { api } from "@api";
import { mensagemErro } from "../lib/format";
import type { QrAutenticador } from "../lib/types";
import { Btn } from "./ui";

const so6 = (v: string) => v.replace(/\D/g, "").slice(0, 6);

/** Campo do código: 6 números do autenticador ou, trocando, um código de reserva. */
function CampoCodigo({ id, reserva, valor, setValor }: { id: string; reserva: boolean; valor: string; setValor: (v: string) => void }) {
  return reserva
    ? <input id={id} className="input codigo-2fa reserva" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={11}
        placeholder="XXXXX-XXXXX" value={valor} onChange={(e) => setValor(e.target.value.toUpperCase())} autoFocus />
    : <input id={id} className="input codigo-2fa" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]*" maxLength={6}
        placeholder="000000" value={valor} onChange={(e) => setValor(so6(e.target.value))} autoFocus />;
}

/** Depois da senha certa: código do Google Authenticator (ou de reserva). */
export function PassoCodigo({ aoEntrar, aoVoltar }: { aoEntrar: () => void; aoVoltar: () => void }) {
  const [reserva, setReserva] = useState(false);
  const [codigo, setCodigo] = useState("");
  const [erro, setErro] = useState("");
  const [loading, setLoading] = useState(false);
  async function confirmar(e?: FormEvent) {
    e?.preventDefault();
    if (!reserva && codigo.length !== 6) return setErro("Digite os 6 números do Google Authenticator.");
    if (reserva && codigo.replace(/[^A-Z0-9]/gi, "").length !== 10) return setErro("O código de reserva tem 10 letras e números.");
    setLoading(true); setErro("");
    try { await api.confirmarEtapa(codigo); aoEntrar(); }
    catch (e2) { setErro(mensagemErro(e2)); setCodigo(""); setLoading(false); }
  }
  // 6º número digitado: confere sozinho
  useEffect(() => { if (!reserva && codigo.length === 6 && !loading) void confirmar(); }, [codigo]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <h1>Duas etapas</h1>
      <p className="lead">{reserva ? "Digite um dos códigos de reserva que você guardou. Cada um vale uma vez." : "Abra o Google Authenticator e digite o código de 6 números do Point Analytics."}</p>
      <form onSubmit={confirmar} noValidate>
        {erro && <div className="login-err" role="alert">{erro}</div>}
        <div className="field">
          <label htmlFor="codigo2fa">{reserva ? "Código de reserva" : "Código do autenticador"}</label>
          <CampoCodigo id="codigo2fa" reserva={reserva} valor={codigo} setValor={(v) => { setCodigo(v); setErro(""); }} />
        </div>
        <Btn type="submit" className="btn btn-primary btn-block" loading={loading}>Entrar</Btn>
      </form>
      <p className="login-foot">
        <button type="button" className="login-link" onClick={() => { setReserva(!reserva); setCodigo(""); setErro(""); }}>
          {reserva ? "Usar o código do autenticador" : "Perdeu o celular? Usar código de reserva"}</button>
      </p>
      <p className="login-foot"><button type="button" className="login-link" onClick={aoVoltar}>Voltar para entrar</button></p>
    </>
  );
}

/** Lista dos 8 códigos de reserva, mostrada uma vez só. */
export function CodigosReserva({ codigos, aoFim, rotulo = "Já guardei, continuar" }: { codigos: string[]; aoFim: () => void; rotulo?: string }) {
  const [copiado, setCopiado] = useState(false);
  return (
    <div className="reserva-2fa">
      <p className="lead">Guarde estes códigos de reserva fora do celular (no papel ou num gerenciador de senhas). Cada um entra uma vez, se você perder o celular. <b>Eles não aparecem de novo.</b></p>
      <ol className="reserva-lista">{codigos.map((c) => <li key={c}>{c}</li>)}</ol>
      <button type="button" className="btn btn-block" onClick={() => navigator.clipboard?.writeText(codigos.join("\n")).then(() => setCopiado(true))}>
        {copiado ? <><Check size={16} /> Copiados</> : <><Copy size={16} /> Copiar os códigos</>}</button>
      <button type="button" className="btn btn-primary btn-block" onClick={aoFim}>{rotulo}</button>
    </div>
  );
}

/**
 * Cadastro do celular: QR (ou botão no próprio celular), primeiro código e códigos de reserva.
 * Logo depois da senha não precisa de nada; pelo Perfil, `credenciais` traz a senha (e o código atual, se já havia cadastro).
 */
export function CadastroAutenticador({ credenciais, aoFim, aoVoltar }: { credenciais?: { senha: string; codigo?: string }; aoFim: () => void; aoVoltar?: () => void }) {
  const [qr, setQr] = useState<QrAutenticador | null>(null);
  const [erro, setErro] = useState("");
  const [codigo, setCodigo] = useState("");
  const [loading, setLoading] = useState(false);
  const [reserva, setReserva] = useState<string[] | null>(null);
  const [copiado, setCopiado] = useState(false);
  const pediu = useRef(false);
  useEffect(() => {
    if (pediu.current) return;
    pediu.current = true;
    api.iniciarDuasEtapas(credenciais ?? {}).then(setQr).catch((e) => setErro(mensagemErro(e)));
  }, [credenciais]);

  async function ativar(e: FormEvent) {
    e.preventDefault();
    if (codigo.length !== 6) return setErro("Digite os 6 números que aparecem no Google Authenticator.");
    setLoading(true); setErro("");
    try { setReserva(await api.ativarDuasEtapas(codigo)); }
    catch (e2) { setErro(mensagemErro(e2)); setCodigo(""); } finally { setLoading(false); }
  }

  if (reserva) return <CodigosReserva codigos={reserva} aoFim={aoFim} />;
  if (!qr) return erro
    ? <><div className="login-err" role="alert">{erro}</div>{aoVoltar && <button type="button" className="btn" onClick={aoVoltar}>Voltar e tentar de novo</button>}</>
    : <p className="lead">Preparando o QR…</p>;
  return (
    <form onSubmit={ativar} noValidate className="cadastro-2fa">
      <ol className="passos-2fa">
        <li>Instale o <b>Google Authenticator</b> no celular.</li>
        <li>Toque em <b>+</b> e leia o QR abaixo. Se estiver no próprio celular, use o botão “Abrir no autenticador”.</li>
        <li>Digite o código de 6 números que aparecer.</li>
      </ol>
      {qr.svg && <div className="qr-2fa" role="img" aria-label="QR para o Google Authenticator" dangerouslySetInnerHTML={{ __html: qr.svg }} />}
      <a className="btn btn-block" href={qr.endereco}><ExternalLink size={16} /> Abrir no autenticador</a>
      <button type="button" className="chave-2fa" onClick={() => navigator.clipboard?.writeText(qr.chave).then(() => setCopiado(true))}
        aria-label="Copiar a chave para digitar no autenticador">
        <span>{qr.chave.replace(/(.{4})/g, "$1 ").trim()}</span>{copiado ? <Check size={16} /> : <Copy size={16} />}
      </button>
      {erro && <div className="login-err" role="alert">{erro}</div>}
      <div className="field">
        <label htmlFor="codigo2fa-novo">Código do autenticador</label>
        <CampoCodigo id="codigo2fa-novo" reserva={false} valor={codigo} setValor={(v) => { setCodigo(v); setErro(""); }} />
      </div>
      <Btn type="submit" className="btn btn-primary btn-block" loading={loading}><ShieldCheck size={16} /> Ativar duas etapas</Btn>
    </form>
  );
}
