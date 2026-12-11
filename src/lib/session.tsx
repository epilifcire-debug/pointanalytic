import { createContext, useContext } from "react";
import type { Me, Papel } from "./types";

export const MeCtx = createContext<Me | null>(null);
export const useMe = () => {
  const c = useContext(MeCtx);
  if (!c) throw new Error("MeCtx ausente");
  return c;
};

/** O que cada papel vê. A regra de verdade está no RLS; isto só esconde o que não vai funcionar. */
export const pode = {
  financeiro: (p: Papel) => p === "master" || p === "financeiro",
  vendedores: (p: Papel) => p === "master" || p === "rh",
  usuarios: (p: Papel) => p === "master",
  excluirImportacao: (p: Papel) => p === "master",
  reabrir: (p: Papel) => p === "master",
};
