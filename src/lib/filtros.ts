import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api } from "@api";
import type { VendaRow } from "./types";
import { hojeISO, mensagemErro, somaDias } from "./format";

export const DIMENSOES = [
  { k: "op", label: "Operação", campo: "operacao" },
  { k: "evento", label: "Evento", campo: "evento" },
  { k: "setor", label: "Setor / tag", campo: "setor" },
  { k: "categoria", label: "Categoria", campo: "categoria" },
  { k: "tipo", label: "Tipo", campo: "tipo" },
] as const;
type Dim = (typeof DIMENSOES)[number];

/** Filtros ficam na URL: trocar de página mantém o recorte, e o link pode ser compartilhado. */
export function useFiltros() {
  const [sp, setSp] = useSearchParams();
  const hoje = hojeISO();
  const f = {
    ini: sp.get("ini") ?? somaDias(hoje, -30),
    fim: sp.get("fim") ?? hoje,
    ...Object.fromEntries(DIMENSOES.map((d) => [d.k, sp.get(d.k) ?? ""])) as Record<Dim["k"], string>,
  };
  const set = useCallback((patch: Record<string, string>) => {
    setSp((atual) => {
      const n = new URLSearchParams(atual);
      for (const [k, v] of Object.entries(patch)) v ? n.set(k, v) : n.delete(k);
      return n;
    }, { replace: true });
  }, [setSp]);
  return { f, set };
}

const valor = (r: VendaRow, d: Dim) => (r[d.campo] ?? "—") as string;

/** Carrega as vendas do período e aplica os filtros. Opções de cada filtro levam em conta os outros (cross-filter). */
export function useVendas() {
  const { f, set } = useFiltros();
  const [rows, setRows] = useState<VendaRow[] | null>(null);
  const [erro, setErro] = useState("");

  const carregar = useCallback(() => {
    let vivo = true;
    setRows(null); setErro("");
    api.vendas(f.ini, f.fim).then((r) => vivo && setRows(r)).catch((e) => vivo && setErro(mensagemErro(e)));
    return () => { vivo = false; };
  }, [f.ini, f.fim]);
  useEffect(carregar, [carregar]);

  const passa = (r: VendaRow, exceto?: Dim) =>
    DIMENSOES.every((d) => d === exceto || !f[d.k] || valor(r, d) === f[d.k]);

  const filtradas = useMemo(() => rows?.filter((r) => passa(r)) ?? null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rows, f.op, f.evento, f.setor, f.categoria, f.tipo]);
  const opcoes = useMemo(() => Object.fromEntries(DIMENSOES.map((d) => [d.k,
    [...new Set((rows ?? []).filter((r) => passa(r, d)).map((r) => valor(r, d)))].sort()])) as Record<Dim["k"], string[]>,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rows, f.op, f.evento, f.setor, f.categoria, f.tipo]);

  return { f, set, rows: filtradas, opcoes, erro, recarregar: carregar };
}
