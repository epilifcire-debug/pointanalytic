import { useEffect, useState, type FormEvent } from "react";
import { LogOut } from "lucide-react";
import { api } from "@api";
import { useMe } from "../lib/session";
import { mensagemErro } from "../lib/format";
import { PAPEIS } from "../lib/types";
import { Btn, Field, useToast } from "../components/ui";
import { Cabecalho } from "../components/Blocos";
import { CadastroAutenticador } from "../components/DuasEtapas";
import { ShieldCheck } from "lucide-react";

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
        {me.papel === "master" && <CartaoDuasEtapas ativo={!!me.duas_etapas_ativo} />}
        <section className="card">
          <h2>Seus dados no app</h2>
          <ul className="insights">
            <li>Guardamos só <b>nome, login, e-mail</b> (se você informar) e o seu <b>perfil de acesso</b>, para você entrar e receber o código de senha.</li>
            <li>A senha e a sessão ficam embaralhadas: ninguém consegue ler.</li>
            <li>O endereço de internet das tentativas de login fica um dia, só para travar quem tenta adivinhar senha.</li>
            <li>Para desativar ou apagar sua conta, fale com o Admin Master.</li>
          </ul>
        </section>
      </div>
    </>
  );
}

/** Admin Master: cadastrar o celular ou trocar de celular (pede a senha e, se já houver cadastro, o código atual). */
function CartaoDuasEtapas({ ativo }: { ativo: boolean }) {
  const [passo, setPasso] = useState<"ver" | "confirmar" | "cadastrar">("ver");
  const [senha, setSenha] = useState("");
  const [codigo, setCodigo] = useState("");
  const [erro, setErro] = useState("");
  const [reservaRestante, setReservaRestante] = useState<number | null>(null);
  const [desligada, setDesligada] = useState(false); // emergência: a senha basta para cadastrar outro celular
  useEffect(() => { api.duasEtapas().then((r) => { setReservaRestante(r.reserva); setDesligada(r.modo === "desligada"); }).catch(() => {}); }, []);
  const pedeCodigo = ativo && !desligada;

  if (passo === "cadastrar") return (
    <section className="card">
      <h2>{ativo ? "Trocar de celular" : "Cadastrar o celular"}</h2>
      <CadastroAutenticador key={`${senha}|${codigo}`} credenciais={{ senha, codigo: pedeCodigo ? codigo : undefined }} aoFim={() => location.reload()} aoVoltar={() => setPasso("confirmar")} />
    </section>
  );
  return (
    <section className="card">
      <h2><ShieldCheck size={20} /> Duas etapas</h2>
      <p className="lead">{ativo
        ? `Ativo: você entra com a senha e o código do Google Authenticator.${reservaRestante !== null ? ` Restam ${reservaRestante} códigos de reserva.` : ""}`
        : "Ainda não cadastrado. O Admin Master entra com senha e com o código do Google Authenticator."}</p>
      {passo === "ver" ? (
        <button className="btn" onClick={() => setPasso("confirmar")}>{ativo ? "Trocar de celular ou gerar códigos novos" : "Cadastrar o celular"}</button>
      ) : (
        <form noValidate onSubmit={(e) => { e.preventDefault(); if (!senha) return setErro("Digite a sua senha."); if (pedeCodigo && !codigo) return setErro("Digite o código atual ou um de reserva."); setErro(""); setPasso("cadastrar"); }}>
          {erro && <div className="login-err" role="alert">{erro}</div>}
          <Field label="Sua senha" htmlFor="s2"><input id="s2" className="input" type="password" autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} /></Field>
          {pedeCodigo && <Field label="Código atual do autenticador (ou um de reserva)" htmlFor="c2">
            <input id="c2" className="input" autoComplete="one-time-code" value={codigo} onChange={(e) => setCodigo(e.target.value)} /></Field>}
          <button type="submit" className="btn btn-primary">Continuar</button>
        </form>
      )}
    </section>
  );
}
