import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api } from "@api";
import type { Check, Closing, Grupo, Importacao, Operacao, PagamentoEventoRow, PagamentoRow, Vendedor } from "./types";
import { hojeISO, mensagemErro, somaDias } from "./format";
import { soma } from "./calc";

export const FORMAS = [
  { id: "CREDITO", nome: "Crédito" },
  { id: "DEBITO", nome: "Débito" },
  { id: "DINHEIRO", nome: "Dinheiro" },
  { id: "PIX", nome: "PIX" },
  { id: "BOLETO", nome: "Boleto" },
  { id: "OUTROS", nome: "Não informada" },
] as const;
export type FormaId = (typeof FORMAS)[number]["id"];
const coluna = (forma: string): FormaId =>
  (["CREDITO", "DEBITO", "DINHEIRO", "PIX", "BOLETO"].includes(forma) ? forma : "OUTROS") as FormaId;

export type LinhaVendedor = {
  id: string | null; nome: string; grupo: string | null; valores: Record<FormaId, number>; total: number;
  semMovimento?: boolean; brutos: string[];
};
const zero = () => Object.fromEntries(FORMAS.map((f) => [f.id, 0])) as Record<FormaId, number>;

export function somarFormas(ls: { valores: Record<FormaId, number> }[]) {
  const t = zero();
  for (const l of ls) for (const f of FORMAS) t[f.id] += l.valores[f.id];
  return t;
}

const chaveVendedor = (p: { seller_id: string | null; seller_name_raw: string }) => p.seller_id ?? `raw:${p.seller_name_raw.trim().toUpperCase()}`;

export type LinhaEvento = { chave: string; nome: string; grupo: string | null; porEvento: Record<string, number>; total: number; geral: number };

/** Vendedor × evento do dia: relatórios por evento cruzados com o geral (o geral é a referência do fechamento). */
export function porEvento(pe: PagamentoEventoRow[], pag: PagamentoRow[], eventosDoDia: { nome: string; total: number }[]) {
  const geral = new Map<string, { nome: string; grupo: string | null; total: number }>();
  for (const p of pag) {
    const g = geral.get(chaveVendedor(p)) ?? { nome: p.vendedor, grupo: p.group_code, total: 0 };
    g.total += p.valor; geral.set(chaveVendedor(p), g);
  }
  const m = new Map<string, LinhaEvento>();
  for (const p of pe) {
    const k = chaveVendedor(p);
    const l = m.get(k) ?? { chave: k, nome: p.vendedor, grupo: p.group_code, porEvento: {}, total: 0, geral: geral.get(k)?.total ?? 0 };
    l.porEvento[p.evento] = (l.porEvento[p.evento] ?? 0) + p.valor; l.total += p.valor;
    m.set(k, l);
  }
  // vendedor que está no geral e em nenhum relatório por evento também entra (mostra a diferença)
  for (const [k, g] of geral) if (!m.has(k)) m.set(k, { chave: k, nome: g.nome, grupo: g.grupo, porEvento: {}, total: 0, geral: g.total });
  const comRelatorio = new Set(pe.map((p) => p.evento.toUpperCase()));
  const eventos = [...new Set([...eventosDoDia.map((e) => e.nome), ...pe.map((p) => p.evento)])];
  return {
    eventos,
    linhas: [...m.values()].sort((a, b) => b.geral - a.geral || b.total - a.total),
    faltando: eventosDoDia.filter((e) => e.total && !comRelatorio.has(e.nome.toUpperCase())).map((e) => e.nome),
    totalPorEvento: Object.fromEntries(eventos.map((e) => [e, soma(pe.filter((p) => p.evento === e).map((p) => p.valor))])),
    formasPorEvento: Object.fromEntries(eventos.map((e) => {
      const t = zero();
      for (const p of pe) if (p.evento === e) t[coluna(p.forma)] += p.valor;
      return [e, t];
    })) as Record<string, Record<FormaId, number>>,
  };
}

/** Relatórios por evento do dia, carregados à parte: se falharem, só o cartão "Por evento" mostra o erro. */
export function usePorEvento(data: string, op: Operacao) {
  const [pe, setPe] = useState<PagamentoEventoRow[] | null>(null);
  const [erro, setErro] = useState("");
  const carregar = useCallback(() => {
    setPe(null); setErro("");
    api.pagamentosEventos(data, op).then(setPe).catch((e) => setErro(mensagemErro(e)));
  }, [data, op]);
  useEffect(carregar, [carregar]);
  return { pe, erro, recarregar: carregar };
}

/** Monta o fechamento de um dia/operação: vendedores por grupo, sem movimento, não classificados e totais. */
export function montar(pag: PagamentoRow[], vendedores: Vendedor[]) {
  const m = new Map<string, LinhaVendedor>();
  for (const p of pag) {
    const k = p.seller_id ?? `raw:${p.seller_name_raw.trim().toUpperCase()}`;
    const l = m.get(k) ?? { id: p.seller_id, nome: p.vendedor, grupo: p.group_code, valores: zero(), total: 0, brutos: [] };
    l.valores[coluna(p.forma)] += p.valor; l.total += p.valor;
    if (!l.brutos.includes(p.seller_name_raw)) l.brutos.push(p.seller_name_raw);
    m.set(k, l);
  }
  const linhas = [...m.values()];
  // comissário cadastrado sem venda no dia aparece como "Sem movimento" (não é erro)
  for (const v of vendedores)
    if (v.active && v.group_code === "COMISSARIOS" && !m.has(v.id))
      linhas.push({ id: v.id, nome: v.name, grupo: v.group_code, valores: zero(), total: 0, semMovimento: true, brutos: [] });
  const naoMapeadas = [...new Set(pag.filter((p) => p.forma === "FORMA_NAO_MAPEADA").map((p) => p.forma_raw))];
  return {
    classificados: linhas.filter((l) => l.grupo),
    naoClassificados: linhas.filter((l) => !l.grupo),
    totais: somarFormas(linhas),
    total: soma(linhas.map((l) => l.total)),
    naoMapeadas,
  };
}

export function useDiaOperacao() {
  const [sp, setSp] = useSearchParams();
  const data = sp.get("data") ?? somaDias(hojeISO(), -1);
  const op = (sp.get("op") as Operacao) || "PRECAJU";
  const set = (patch: { data?: string; op?: string }) => setSp((a) => {
    const n = new URLSearchParams(a);
    Object.entries(patch).forEach(([k, v]) => v && n.set(k, v));
    return n;
  }, { replace: true });
  return { data, op, set };
}

type Dados = {
  pag: PagamentoRow[]; vendedores: Vendedor[]; grupos: Grupo[]; closing: Closing | null; checks: Check[];
  eventTotal: number; eventos: { nome: string; total: number }[]; importacao: Importacao | null;
};

export function useFechamento(data: string, op: Operacao) {
  const [d, setD] = useState<Dados | null>(null);
  const [erro, setErro] = useState("");
  const carregar = useCallback(async (silencioso = false) => {
    if (!silencioso) { setD(null); setErro(""); }
    try {
      const [pag, vendedores, grupos, fech, vendas, imps] = await Promise.all([
        api.pagamentos(data, op), api.vendedores(), api.grupos(), api.fechamento(data, op), api.vendas(data, data), api.importacoes(data, data),
      ]);
      const doDia = vendas.filter((v) => v.operacao === op);
      const eventos = [...new Set(doDia.map((v) => v.evento))].map((nome) => ({ nome, total: soma(doDia.filter((v) => v.evento === nome).map((v) => v.total)) }))
        .sort((a, b) => b.total - a.total);
      setD({
        pag, vendedores, grupos, ...fech, eventos,
        eventTotal: soma(doDia.map((v) => v.total)),
        importacao: imps.find((i) => i.operacao === op && i.period_start === data && i.period_end === data && !i.evento) ?? null,
      });
    } catch (e) { setErro(mensagemErro(e)); }
  }, [data, op]);
  useEffect(() => { carregar(); }, [carregar]);
  return { d, erro, recarregar: carregar };
}
