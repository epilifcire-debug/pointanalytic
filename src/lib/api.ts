// Cliente da API do servidor (Postgres da Shard). Sessão em cookie HttpOnly: o navegador manda sozinho.
import type { Api } from "./types";

const ouvintes = new Set<(logado: boolean) => void>();
const avisar = (logado: boolean) => ouvintes.forEach((f) => f(logado));

async function chamar<T>(metodo: string, caminho: string, corpo?: unknown): Promise<T> {
  let r: Response;
  try {
    r = await fetch(caminho, {
      method: metodo,
      credentials: "same-origin",
      headers: corpo === undefined ? {} : { "Content-Type": "application/json" },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
    });
  } catch {
    throw new Error("Sem conexão com o servidor. Verifique a internet e tente de novo.");
  }
  const dados = r.headers.get("content-type")?.includes("json") ? await r.json() : null;
  if (!r.ok) {
    if (r.status === 401 && !/^\/api\/(entrar|senha\/|etapa|duas-etapas\/(iniciar|ativar))/.test(caminho)) avisar(false); // sessão caiu: volta para o login
    throw Object.assign(new Error(dados?.erro ?? `Erro ${r.status}.`), { status: r.status });
  }
  return dados as T;
}
const get = <T>(c: string) => chamar<T>("GET", c);
const post = <T>(c: string, b: unknown = {}) => chamar<T>("POST", c, b);
const qs = (o: Record<string, string>) => new URLSearchParams(o).toString();

function base64(buf: ArrayBuffer) {
  const bytes = new Uint8Array(buf);
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export const api: Api = {
  modoDemo: false,

  // quem chama abre o painel (depois da transição) ou a tela do código
  async entrar(login, senha) { return (await post<{ etapa?: "codigo" | "cadastrar" }>("/api/entrar", { login, senha, etapas: true })).etapa ?? null; },
  async etapaAberta() { return (await get<{ etapa: "codigo" | "cadastrar" | null }>("/api/etapa")).etapa; },
  async confirmarEtapa(codigo) { await post("/api/etapa/confirmar", { codigo }); },
  iniciarDuasEtapas: (b) => post("/api/duas-etapas/iniciar", b),
  async ativarDuasEtapas(codigo) { return (await post<{ reserva: string[] }>("/api/duas-etapas/ativar", { codigo })).reserva; },
  duasEtapas: () => get("/api/duas-etapas"),
  async zerarDuasEtapas(id) { await post(`/api/usuarios/${id}/zerar-duas-etapas`); },
  async sair() { await post("/api/sair").catch(() => {}); avisar(false); },
  async sessaoAtiva() {
    try { await get("/api/me"); return true; } catch (e) { if ((e as { status?: number }).status === 401) return false; throw e; }
  },
  aoMudarSessao(cb) { ouvintes.add(cb); return () => { ouvintes.delete(cb); }; },
  me: () => get("/api/me"),
  async trocarMinhaSenha(senha) { await post("/api/minha-senha", { senha }); },
  async pedirCodigo(login) { await post("/api/senha/pedir", { login }); },
  async verificarCodigo(login, codigo) { await post("/api/senha/verificar", { login, codigo }); },
  async confirmarCodigo(login, codigo, senha) { await post("/api/senha/confirmar", { login, codigo, senha }); },

  vendas: (ini, fim) => get(`/api/vendas?${qs({ ini, fim })}`),
  pagamentos: (data, op) => get(`/api/pagamentos?${qs({ data, op })}`),
  pagamentosEventos: (data, op) => get(`/api/pagamentos-eventos?${qs({ data, op })}`),
  grupos: () => get("/api/grupos"),
  vendedores: () => get("/api/vendedores"),
  async salvarVendedor(v) { return (await post<{ id: string }>("/api/vendedores", v)).id; },
  async adicionarAlias(seller_id, alias) { return (await post<{ id: string }>("/api/aliases", { seller_id, alias })).id; },
  async removerAlias(id) { await chamar("DELETE", `/api/aliases/${id}`); },
  nomesPendentes: () => get("/api/pendentes"),
  async classificarNome(nome, seller_id) { await post("/api/classificar", { nome, seller_id }); },

  fechamento: (data, op) => get(`/api/fechamento?${qs({ data, op })}`),
  async marcarConferido(data, operacao, seller_id, checked) { await post("/api/conferir", { data, operacao, seller_id, checked }); },
  async fecharDia(data, operacao) { await post("/api/fechar", { data, operacao }); },
  async reabrirDia(data, operacao) { await post("/api/reabrir", { data, operacao }); },

  importacoes: (ini, fim) => get(`/api/importacoes?${qs({ ini, fim })}`),
  async importar(arquivo, _sha, rel, operacao, texto) {
    const { vendas, pagamentos, consolidado, avisos, period_start, period_end, report_generated_at,
      total_quantity, event_total, financial_total, total_amount } = rel;
    await post("/api/importar", {
      pdf_base64: base64(await arquivo.arrayBuffer()),
      dados: { file_name: arquivo.name, operacao, period_start, period_end, report_generated_at, total_quantity,
        event_total, financial_total, total_amount, vendas, pagamentos, consolidado, avisos, raw_text: texto },
    });
  },
  linkPdf: (imp) => `/api/importacoes/${imp.id}/pdf`,
  async excluirImportacao(imp) { await chamar("DELETE", `/api/importacoes/${imp.id}`); },

  usuarios: () => get("/api/usuarios"),
  async criarUsuario(nome, login, email, papel) { return (await post<{ provisoria: string }>("/api/usuarios", { nome, login, email, papel })).provisoria; },
  async editarUsuario(id, nome, email, papel, ativo) { await chamar("PATCH", `/api/usuarios/${id}`, { nome, email, papel, ativo }); },
  async trocarSenha(id) { return (await post<{ provisoria: string }>(`/api/usuarios/${id}/senha`)).provisoria; },
};
