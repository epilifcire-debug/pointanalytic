import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api } from "@api";
import type { Check, Closing, Grupo, Importacao, Operacao, PagamentoRow, Vendedor } from "./types";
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
  eventTotal: number; importacao: Importacao | null;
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
      setD({
        pag, vendedores, grupos, ...fech,
        eventTotal: soma(vendas.filter((v) => v.operacao === op).map((v) => v.total)),
        importacao: imps.find((i) => i.operacao === op && i.period_start === data && i.period_end === data) ?? null,
      });
    } catch (e) { setErro(mensagemErro(e)); }
  }, [data, op]);
  useEffect(() => { carregar(); }, [carregar]);
  return { d, erro, recarregar: carregar };
}
