import type { Relatorio } from "./parser";

export type Papel = "master" | "financeiro" | "rh" | "leitura";
export type Operacao = "PRECAJU" | "SHOWS";
export const OPERACOES: { id: Operacao; nome: string }[] = [
  { id: "PRECAJU", nome: "Pré-Caju" },
  { id: "SHOWS", nome: "Shows" },
];
export const PAPEIS: Record<Papel, string> = {
  master: "Admin Master", financeiro: "Admin Financeiro", rh: "Admin RH", leitura: "Consulta",
};

export type Me = { id: string; nome: string; login: string; email: string | null; papel: Papel; duas_etapas_ativo?: boolean; trocar_senha?: boolean };
export type Etapa = "codigo" | "cadastrar";
export type QrAutenticador = { endereco: string; chave: string; svg: string };
export type ResumoDuasEtapas = { ativo: boolean; reserva: number; modo: "opcional" | "obrigatoria" | "desligada"; cadastrados: string[] };

export type VendaRow = {
  data: string; operacao: Operacao; evento: string; setor: string | null; categoria: string | null;
  lote: string | null; tipo: string | null; valor_unitario: number | null; quantidade: number; total: number;
};
export type PagamentoRow = {
  data: string; operacao: Operacao; seller_id: string | null; vendedor: string; seller_name_raw: string;
  group_code: string | null; forma: string; forma_raw: string; valor: number;
};
/** Vendedor × evento: vem dos relatórios de um evento só. */
export type PagamentoEventoRow = {
  data: string; operacao: Operacao; evento: string; seller_id: string | null; vendedor: string; seller_name_raw: string;
  group_code: string | null; forma: string; valor: number;
};
export type Grupo = { code: string; name: string; ordem: number };
export type Vendedor = {
  id: string; name: string; group_code: string; fixo: boolean; active: boolean;
  aliases: { id: string; alias: string }[];
};
export type Pendente = { nome: string; ocorrencias: number; valor: number; ultima_data: string };
export type Closing = {
  id: string; date: string; operacao: Operacao; status: "aberto" | "fechado";
  event_total: number | null; financial_total: number | null; difference: number | null; closed_at: string | null;
};
export type Check = { seller_id: string; checked: boolean; checked_at: string; checked_by_nome: string | null };
export type Importacao = {
  id: string; file_name: string; operacao: Operacao; evento: string | null; period_start: string; period_end: string;
  imported_at: string; status: string; total_quantity: number | null; total_amount: number | null;
  event_total: number | null; financial_total: number | null; validation_status: "pendente" | "ok" | "divergente";
  validation_difference: number | null; tem_pdf?: boolean; consolidado: Relatorio["consolidado"] | null; parse_warnings: string[] | null;
};
export type UsuarioRow = { id: string; nome: string; login: string; email: string | null; papel: Papel; ativo: boolean };

export interface Api {
  modoDemo: boolean;
  /** null: entrou. "codigo"/"cadastrar": senha certa de admin, falta a segunda etapa. */
  entrar(login: string, senha: string): Promise<Etapa | null>;
  etapaAberta(): Promise<Etapa | null>;
  confirmarEtapa(codigo: string): Promise<void>;
  iniciarDuasEtapas(b: { senha?: string; codigo?: string }): Promise<QrAutenticador>;
  /** Devolve os 8 códigos de reserva (mostrados uma vez só). */
  ativarDuasEtapas(codigo: string): Promise<string[]>;
  duasEtapas(): Promise<ResumoDuasEtapas>;
  zerarDuasEtapas(id: string): Promise<void>;
  sair(): Promise<void>;
  sessaoAtiva(): Promise<boolean>;
  aoMudarSessao(cb: (logado: boolean) => void): () => void;
  me(): Promise<Me>;
  trocarMinhaSenha(senha: string): Promise<void>;
  pedirCodigo(login: string): Promise<void>;
  verificarCodigo(login: string, codigo: string): Promise<void>;
  confirmarCodigo(login: string, codigo: string, senha: string): Promise<void>;

  vendas(ini: string, fim: string): Promise<VendaRow[]>;
  pagamentos(data: string, operacao: Operacao): Promise<PagamentoRow[]>;
  pagamentosEventos(data: string, operacao: Operacao): Promise<PagamentoEventoRow[]>;
  grupos(): Promise<Grupo[]>;
  vendedores(): Promise<Vendedor[]>;
  salvarVendedor(v: { id?: string; name: string; group_code: string; active: boolean }): Promise<string>;
  adicionarAlias(seller_id: string, alias: string): Promise<string>;
  removerAlias(id: string): Promise<void>;
  nomesPendentes(): Promise<Pendente[]>;
  classificarNome(nome: string, seller_id: string): Promise<void>;

  fechamento(data: string, operacao: Operacao): Promise<{ closing: Closing | null; checks: Check[] }>;
  marcarConferido(data: string, operacao: Operacao, seller_id: string, checked: boolean): Promise<void>;
  fecharDia(data: string, operacao: Operacao): Promise<void>;
  reabrirDia(data: string, operacao: Operacao): Promise<void>;

  importacoes(ini: string, fim: string): Promise<Importacao[]>;
  importar(arquivo: File, sha256: string, rel: Relatorio, operacao: Operacao, texto: string): Promise<void>;
  linkPdf(imp: Importacao): string;
  excluirImportacao(imp: Importacao): Promise<void>;

  usuarios(): Promise<UsuarioRow[]>;
  criarUsuario(nome: string, login: string, email: string, papel: Papel): Promise<string>; // devolve a senha provisória
  editarUsuario(id: string, nome: string, email: string, papel: Papel, ativo: boolean): Promise<void>;
  trocarSenha(id: string): Promise<string>; // nova senha provisória
}
