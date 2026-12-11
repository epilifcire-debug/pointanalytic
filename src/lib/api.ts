import { createClient } from "@supabase/supabase-js";
import type { Api, Check, Closing, Importacao, Me, PagamentoRow, VendaRow, Vendedor } from "./types";

// Valores públicos (URL + chave publishable). Nada secreto aqui: a segurança está no RLS.
// Em produção vêm de /config.js (variáveis do painel da Shard Cloud); no dev, do .env do Vite.
const CFG = (window as unknown as { __CFG__?: { url: string; key: string; dominio: string } | null }).__CFG__;
const URL_ = CFG?.url || (import.meta.env.VITE_SUPABASE_URL as string);
const KEY = CFG?.key || (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string);
const DOMINIO = CFG?.dominio || (import.meta.env.VITE_LOGIN_DOMAIN as string) || "pointanalytics.local";
if (!URL_ || !KEY) throw new Error("Configuração ausente: VITE_SUPABASE_URL e VITE_SUPABASE_PUBLISHABLE_KEY.");

export const supabase = createClient(URL_, KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
});

const ok = <T>(r: { data: T; error: unknown }) => {
  if (r.error) throw r.error;
  return r.data;
};

// PostgREST devolve no máximo 1000 linhas por vez: busca em páginas
// shortcut: agrega no navegador; se o período passar de ~50 mil linhas, trocar por RPC de agregação no banco
async function todas<T>(montar: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>) {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const r = await montar(from, from + 999);
    const d = ok(r) ?? [];
    out.push(...d);
    if (d.length < 1000) return out;
  }
}

export const api: Api = {
  modoDemo: false,

  async entrar(login, senha) {
    const l = login.trim().toLowerCase();
    const email = l.includes("@") ? l : `${l.replace(/\s+/g, ".")}@${DOMINIO}`;
    const { error } = await supabase.auth.signInWithPassword({ email, password: senha });
    if (error) throw error;
  },
  async sair() { await supabase.auth.signOut(); },
  async sessaoAtiva() { return !!(await supabase.auth.getSession()).data.session; },
  aoMudarSessao(cb) {
    const { data } = supabase.auth.onAuthStateChange((_e, s) => cb(!!s));
    return () => data.subscription.unsubscribe();
  },
  async me() {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error("Sessão expirada.");
    const p = ok(await supabase.from("usuarios").select("id,nome,email,papel,ativo").eq("id", user.id).maybeSingle()) as (Me & { ativo: boolean }) | null;
    if (!p) { await supabase.auth.signOut(); throw new Error("Seu usuário ainda não tem perfil no Point Analytics. Fale com o Admin Master."); }
    if (!p.ativo) { await supabase.auth.signOut(); throw new Error("Seu acesso está desativado. Fale com o Admin Master."); }
    return { id: p.id, nome: p.nome, email: p.email, papel: p.papel };
  },
  async trocarMinhaSenha(senha) { const { error } = await supabase.auth.updateUser({ password: senha }); if (error) throw error; },

  async vendas(ini, fim) {
    return (await todas<VendaRow>((a, b) => supabase.from("v_vendas").select("*").gte("data", ini).lte("data", fim).order("data").range(a, b)))
      .map((v) => ({ ...v, total: Number(v.total), valor_unitario: v.valor_unitario == null ? null : Number(v.valor_unitario) }));
  },
  async pagamentos(data, operacao) {
    return (await todas<PagamentoRow>((a, b) => supabase.from("v_pagamentos").select("*").eq("data", data).eq("operacao", operacao).range(a, b)))
      .map((p) => ({ ...p, valor: Number(p.valor) }));
  },
  async grupos() { return ok(await supabase.from("seller_groups").select("code,name,ordem").order("ordem")) ?? []; },
  async vendedores() {
    const vs = ok(await supabase.from("sellers").select("id,name,group_code,fixo,active,seller_aliases(id,alias)").order("name")) as (Omit<Vendedor, "aliases"> & { seller_aliases: Vendedor["aliases"] })[];
    return vs.map(({ seller_aliases, ...v }) => ({ ...v, aliases: seller_aliases ?? [] }));
  },
  async salvarVendedor({ id, ...v }) {
    const nome = { ...v, name: v.name.trim() };
    const r = id
      ? await supabase.from("sellers").update(nome).eq("id", id).select("id").single()
      : await supabase.from("sellers").insert(nome).select("id").single();
    if (r.error?.code === "23505") throw new Error("Já existe um vendedor com este nome.");
    return (ok(r) as { id: string }).id;
  },
  async adicionarAlias(seller_id, alias) {
    const r = await supabase.from("seller_aliases").insert({ seller_id, alias: alias.trim() }).select("id").single();
    if (r.error?.code === "23505") throw new Error("Esse apelido já está ligado a um vendedor.");
    return (ok(r) as { id: string }).id;
  },
  async removerAlias(id) { ok(await supabase.from("seller_aliases").delete().eq("id", id)); },
  async nomesPendentes() {
    return ((ok(await supabase.rpc("nomes_pendentes")) ?? []) as { nome: string; ocorrencias: number; valor: number; ultima_data: string }[])
      .map((p) => ({ ...p, valor: Number(p.valor), ocorrencias: Number(p.ocorrencias) }));
  },
  async classificarNome(nome, seller_id) { ok(await supabase.rpc("classificar_nome", { p_nome: nome, p_seller_id: seller_id })); },

  async fechamento(data, operacao) {
    const closing = ok(await supabase.from("daily_closings").select("*").eq("date", data).eq("operacao", operacao).maybeSingle()) as Closing | null;
    const checks = closing
      ? (ok(await supabase.from("seller_checks").select("seller_id,checked,checked_at,checked_by_nome").eq("closing_id", closing.id)) as Check[])
      : [];
    return { closing, checks };
  },
  async marcarConferido(data, operacao, seller_id, checked) {
    ok(await supabase.rpc("marcar_conferido", { p_data: data, p_operacao: operacao, p_seller_id: seller_id, p_checked: checked }));
  },
  async fecharDia(data, operacao) { ok(await supabase.rpc("fechar_dia", { p_data: data, p_operacao: operacao })); },
  async reabrirDia(data, operacao) { ok(await supabase.rpc("reabrir_dia", { p_data: data, p_operacao: operacao })); },

  async importacoes(ini, fim) {
    return (ok(await supabase.from("report_imports")
      .select("id,file_name,file_path,operacao,period_start,period_end,imported_at,status,total_quantity,total_amount,event_total,financial_total,validation_status,validation_difference,consolidado,parse_warnings")
      .lte("period_start", fim).gte("period_end", ini).order("period_start", { ascending: false }).order("imported_at", { ascending: false })) ?? []) as Importacao[];
  },
  async importar(arquivo, sha256, rel, operacao, texto) {
    const [a, m] = (rel.period_start ?? "0000-00").split("-");
    const path = `${operacao}/${a}/${m}/relatorio-${rel.period_start}_${rel.period_end}-${sha256.slice(0, 8)}.pdf`;
    const up = await supabase.storage.from("relatorios").upload(path, arquivo, { contentType: "application/pdf", upsert: false });
    if (up.error && !/exists|duplicate/i.test(up.error.message)) throw up.error;
    const { vendas, pagamentos, consolidado, avisos, period_start, period_end, report_generated_at,
      total_quantity, event_total, financial_total, total_amount } = rel;
    const r = await supabase.rpc("importar_relatorio", { p: {
      file_name: arquivo.name, file_path: path, file_sha256: sha256, file_size: arquivo.size, operacao,
      period_start, period_end, report_generated_at, total_quantity, event_total, financial_total, total_amount,
      vendas, pagamentos, consolidado, avisos, raw_text: texto,
    } });
    if (r.error) {
      if (!up.error) await supabase.storage.from("relatorios").remove([path]); // não deixa PDF órfão
      throw r.error;
    }
  },
  async linkPdf(path) {
    return (ok(await supabase.storage.from("relatorios").createSignedUrl(path, 300)) as { signedUrl: string }).signedUrl;
  },
  async excluirImportacao(imp) {
    ok(await supabase.from("report_imports").delete().eq("id", imp.id));
    await supabase.storage.from("relatorios").remove([imp.file_path]);
  },

  async usuarios() { return ok(await supabase.from("usuarios").select("id,nome,email,papel,ativo").order("nome")) ?? []; },
  async criarUsuario(nome, login, senha, papel) {
    ok(await supabase.rpc("admin_criar_usuario", { p_nome: nome, p_login: login, p_senha: senha, p_papel: papel }));
  },
  async editarUsuario(id, nome, papel, ativo) {
    ok(await supabase.rpc("admin_editar_usuario", { p_id: id, p_nome: nome, p_papel: papel, p_ativo: ativo }));
  },
  async trocarSenha(id, senha) { ok(await supabase.rpc("admin_trocar_senha", { p_id: id, p_senha: senha })); },
};
