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
