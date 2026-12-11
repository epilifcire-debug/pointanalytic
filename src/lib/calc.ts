/** Soma por chave, mantendo quantidade e valor. Ordena por valor desc. */
export function agrupar<T>(rows: T[], chave: (r: T) => string, q: (r: T) => number, v: (r: T) => number) {
  const m = new Map<string, { chave: string; qtd: number; valor: number }>();
  for (const r of rows) {
    const k = chave(r);
    const a = m.get(k) ?? { chave: k, qtd: 0, valor: 0 };
    a.qtd += q(r); a.valor += v(r);
    m.set(k, a);
  }
  return [...m.values()].sort((a, b) => b.valor - a.valor);
}
export const soma = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
export const centavos = (n: number) => Math.round(n * 100);

/** Número do lote ("1° LOTE ...", "2º LOTE ...") ou null quando não é numerado (promocional, extra...). */
export const numeroDoLote = (nome: string) => { const m = /^\s*(\d+)\s*[°ºª]?\s*LOTE/i.exec(nome); return m ? Number(m[1]) : null; };

/** Ordem em que os lotes saem: promocional primeiro, depois 1º, 2º, 3º...; outros lotes sem número no fim. */
export function ordenarLotes<T extends { lote: string }>(ls: T[]): T[] {
  const ordem = (l: T) => /PROMOCIONAL/i.test(l.lote) ? -1 : numeroDoLote(l.lote) ?? Infinity;
  return [...ls].sort((a, b) => ordem(a) - ordem(b)); // sort estável: empates mantêm a ordem por valor
}
