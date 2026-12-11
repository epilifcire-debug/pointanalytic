/** Exporta CSV (separador ;, com BOM) que o Excel abre direto em pt-BR. */
export function baixarCsv(nome: string, cab: string[], linhas: (string | number | null | undefined)[][]) {
  const cel = (x: string | number | null | undefined) => {
    const s = x == null ? "" : typeof x === "number" ? x.toLocaleString("pt-BR", { useGrouping: false, maximumFractionDigits: 2 }) : x;
    return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const txt = "﻿" + [cab, ...linhas].map((l) => l.map(cel).join(";")).join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([txt], { type: "text/csv;charset=utf-8" }));
  a.download = `${nome}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
