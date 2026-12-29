import { Component, useEffect, type ReactNode } from "react";
import { abrirApp } from "../lib/transicoes-login";

const TEXTOS = {
  "404": { codigo: "404", titulo: "Esta página não existe", texto: "O endereço pode ter mudado ou sido digitado errado. Volte ao painel e siga pelo menu.", acao: "Voltar ao painel" },
  erro: { codigo: "ERRO", titulo: "Algo travou ao abrir esta tela", texto: "Recarregue a página. Se continuar, copie os detalhes abaixo e envie para o suporte.", acao: "Recarregar" },
  offline: { codigo: "OFF", titulo: "Você está sem internet", texto: "Os dados vêm do servidor. Assim que a conexão voltar, toque em tentar de novo.", acao: "Tentar de novo" },
  permissao: { codigo: "403", titulo: "Seu perfil não acessa esta área", texto: "Peça ao Admin Master para liberar, se precisar dela no seu trabalho.", acao: "Voltar ao painel" },
} as const;
export type TipoErro = keyof typeof TEXTOS;

/** Tela de erro com a identidade do app: um ingresso "não validado", com o código no canhoto. */
export function ErrorScreen({ kind, detalhe }: { kind: TipoErro; detalhe?: string }) {
  const t = TEXTOS[kind];
  useEffect(() => { abrirApp("persiana", { anima: false }); }, []);
  const agir = () => (kind === "erro" || kind === "offline" ? location.reload() : location.assign("/"));
  return (
    <main className="erro-tela">
      <div className="ticket erro-ticket">
        <div className="ticket-corpo">
          <img src={`${import.meta.env.BASE_URL}logo.png`} alt="Point Analytics" width={44} height={44} />
          <h1>{t.titulo}</h1>
          <p>{t.texto}</p>
          <button className="btn btn-primary" onClick={agir}>{t.acao}</button>
          {detalhe && (
            <details className="erro-detalhe"><summary>Detalhes para o suporte</summary>
              <pre>{detalhe}</pre>
              <button className="btn btn-ghost" onClick={() => navigator.clipboard?.writeText(detalhe)}>Copiar detalhes</button>
            </details>
          )}
        </div>
        <div className="picote" aria-hidden />
        <div className="ticket-canhoto"><span>{t.codigo}</span><small>não validado</small></div>
      </div>
      <p className="efc-sign"><a href="https://www.efcsys.com" target="_blank" rel="noreferrer">by: efcsys</a></p>
    </main>
  );
}

export class ErroBoundary extends Component<{ children: ReactNode }, { erro: string | null }> {
  state = { erro: null as string | null };
  static getDerivedStateFromError(e: unknown) { return { erro: e instanceof Error ? `${e.name}: ${e.message}` : String(e) }; }
  render() { return this.state.erro ? <ErrorScreen kind="erro" detalhe={this.state.erro} /> : this.props.children; }
}
