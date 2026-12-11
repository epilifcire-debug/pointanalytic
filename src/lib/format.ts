const moeda = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const inteiro = new Intl.NumberFormat("pt-BR");
export const brl = (n: number | null | undefined) => (n == null ? "—" : moeda.format(n));
export const qtd = (n: number | null | undefined) => (n == null ? "—" : inteiro.format(n));
export const pct = (n: number) => `${(n * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1, minimumFractionDigits: 1 })}%`;
export const dataBR = (iso: string | null | undefined) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "—");
export const dataHoraBR = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—";
export const hojeISO = (d = new Date()) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
export const somaDias = (iso: string, n: number) => { const d = new Date(`${iso}T12:00:00`); d.setDate(d.getDate() + n); return hojeISO(d); };
export const iniciais = (nome: string) => nome.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join("").toUpperCase();

/** Mensagem curta e sem culpar a pessoa, a partir de qualquer erro. */
export function mensagemErro(e: unknown): string {
  const err = e as { message?: string; code?: string; status?: number };
  const m = err?.message ?? String(e);
  if (/Invalid login credentials/i.test(m)) return "Usuário ou senha não conferem. Confira e tente de novo.";
  if (/Failed to fetch|NetworkError|network/i.test(m)) return "Sem conexão com o servidor. Verifique a internet e tente de novo.";
  if (err?.code === "42501" || /permission denied|row-level security/i.test(m)) return "Seu perfil não tem acesso a esta ação.";
  if (/JWT expired|session/i.test(m)) return "Sua sessão expirou. Entre de novo.";
  return m.length > 200 ? `${m.slice(0, 200)}…` : m;
}
