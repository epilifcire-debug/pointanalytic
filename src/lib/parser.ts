// Leitor do relatório "Vendas por Evento sem Cortesias" (Múltiplos Eventos Detalhado) do Point do Ingresso.
// Entrada: linhas de texto do PDF (uma por linha visual). Saída: dados estruturados + conferência dos subtotais.
// Não descarta nada: forma de pagamento ou tipo desconhecido segue com o texto original.

export type Venda = {
  evento: string; setor: string | null; categoria: string | null; lote: string; tipo: string;
  valor_unitario: number; quantidade: number; total: number;
};
export type Pagamento = { vendedor: string; forma: string; valor: number };
export type LinhaConsolidado = { forma: string; parcelas: number | null; valor: number };
export type Relatorio = {
  period_start: string | null; period_end: string | null; report_generated_at: string | null;
  vendas: Venda[]; pagamentos: Pagamento[]; consolidado: LinhaConsolidado[];
  eventos: { nome: string; quantidade: number; total: number }[];
  total_quantity: number | null; event_total: number | null; financial_total: number | null; total_amount: number | null;
  avisos: string[];
};

const VALOR = String.raw`-?\d{1,3}(?:\.\d{3})*,\d{2}`;
const RE = {
  periodo: /Per[ií]odo:?\s*(\d{2}\/\d{2}\/\d{4})\s*(?:à|a|até)\s*(\d{2}\/\d{2}\/\d{4})/i,
  gerado: /^(\d{2}\/\d{2}\/(?:\d{4}|\d{2})),?\s+(\d{2}:\d{2})/, // impressão do navegador: 17/12/2026 ou 17/12/26
  ruido: /^(https?:\/\/|Relat[óo]rio$|\d+\s*\/\s*\d+$)/i,
  secVendas: /Vendas por Evento/i,
  secUsuarios: /Vendas por Usu[áa]rio/i,
  secConsolidado: /Consolidado por Forma/i,
  cabLote: /^Lote\b.*\bQtd\b/i,
  cabForma: /^Forma\b.*Valor/i,
  cabConsolidado: /^Forma de Pagamento\b/i,
  linhaVenda: new RegExp(`^(.+?)\\s+(${VALOR})\\s+(\\d+)\\s+(${VALOR})$`),
  subtotalCat: new RegExp(`^Subtotal\\s*\\((.*?)\\s*\\)\\s*:?\\s*(\\d+)\\s+(${VALOR})$`, "i"),
  totalEvento: new RegExp(`^Total Evento\\s+(.+?)\\s*:?\\s*Qtd:?\\s*(\\d+)\\s*\\|?\\s*R\\$\\s*(${VALOR})$`, "i"),
  totalGeralVendas: new RegExp(`^Total Geral:?\\s*Qtd:?\\s*(\\d+)\\s*\\|?\\s*R\\$\\s*(${VALOR})$`, "i"),
  subtotalUsuario: new RegExp(`^Subtotal:?\\s*(${VALOR})$`, "i"),
  totalGeralValor: new RegExp(`^Total Geral:?\\s*(?:R\\$\\s*)?(${VALOR})$`, "i"),
  linhaValor: new RegExp(`^(.+?)\\s+(${VALOR})$`),
  linhaConsolidado: new RegExp(`^(.+?)\\s+(-|\\d+\\s*x)\\s+(${VALOR})$`, "i"),
};

export const num = (s: string) => Number(s.replace(/\./g, "").replace(",", "."));
const iso = (br: string) => { const [d, m, a] = br.split("/"); return `${a.length === 2 ? "20" + a : a}-${m}-${d}`; };
const cent = (n: number) => Math.round(n * 100);
const brl = (n: number) => n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();

// Tipo dinâmico: MEIA/INTEIRA/SOLIDÁRIA vêm no nome do lote (Precaju) ou na própria categoria (shows).
const TIPOS_NO_LOTE = ["MEIA", "INTEIRA", "SOLIDARIA"];
export function tipoDoLote(lote: string, categoria: string | null) {
  const l = semAcento(lote);
  return TIPOS_NO_LOTE.find((t) => new RegExp(`\\b${t}\\b`).test(l)) ?? (categoria ? semAcento(categoria) : "SEM TIPO");
}

export function parseRelatorio(texto: string): Relatorio {
  const r: Relatorio = {
    period_start: null, period_end: null, report_generated_at: null,
    vendas: [], pagamentos: [], consolidado: [], eventos: [],
    total_quantity: null, event_total: null, financial_total: null, total_amount: null, avisos: [],
  };
  let secao: "vendas" | "usuarios" | "consolidado" | null = null;
  let pend: string[] = [];
  let evento = "", setor: string | null = null, categoria: string | null = null, vendedor = "";
  let cat = { q: 0, v: 0 }, ev = { q: 0, v: 0 }, usu = 0;

  for (const bruta of texto.split(/\r?\n/)) {
    const l = bruta.replace(/\s+/g, " ").trim();
    if (!l) continue;

    const g = RE.gerado.exec(l);
    if (g) { // cabeçalho de página do navegador: data/hora de geração
      if (!r.report_generated_at) r.report_generated_at = `${iso(g[1])}T${g[2]}:00-03:00`;
      continue;
    }
    const p = RE.periodo.exec(l);
    if (p) { r.period_start = iso(p[1]); r.period_end = iso(p[2]); continue; }
    if (RE.ruido.test(l)) continue;
    if (RE.secUsuarios.test(l)) { secao = "usuarios"; pend = []; continue; }
    if (RE.secConsolidado.test(l)) { secao = "consolidado"; pend = []; continue; }
    if (RE.secVendas.test(l)) { secao = "vendas"; pend = []; continue; }

    if (secao === "vendas") {
      let m: RegExpExecArray | null;
      if (RE.cabLote.test(l)) {
        // linhas soltas antes do cabeçalho: [evento, setor, categoria]; 0 = tabela continuou na outra página
        const n = pend.length;
        if (n >= 3) { evento = pend[n - 3]; setor = pend[n - 2]; categoria = pend[n - 1]; ev = { q: 0, v: 0 }; }
        else if (n === 2) { setor = pend[0]; categoria = pend[1]; }
        else if (n === 1) { categoria = pend[0]; }
        if (n >= 1) cat = { q: 0, v: 0 };
        pend = [];
      } else if ((m = RE.subtotalCat.exec(l))) {
        if (cat.q !== Number(m[2]) || cent(cat.v) !== cent(num(m[3])))
          r.avisos.push(`Subtotal de ${evento} / ${categoria}: lido ${m[2]} | R$ ${m[3]}, somado ${cat.q} | R$ ${brl(cat.v)}.`);
        cat = { q: 0, v: 0 };
      } else if ((m = RE.totalEvento.exec(l))) {
        const q = Number(m[2]), v = num(m[3]);
        if (ev.q !== q || cent(ev.v) !== cent(v))
          r.avisos.push(`Total do evento ${m[1]}: lido ${q} | R$ ${m[3]}, somado ${ev.q} | R$ ${brl(ev.v)}.`);
        r.eventos.push({ nome: evento || m[1], quantidade: q, total: v });
        pend = [];
      } else if ((m = RE.totalGeralVendas.exec(l))) {
        r.total_quantity = Number(m[1]); r.event_total = num(m[2]);
      } else if ((m = RE.linhaVenda.exec(l)) && evento) {
        const v: Venda = {
          evento, setor, categoria, lote: m[1], tipo: tipoDoLote(m[1], categoria),
          valor_unitario: num(m[2]), quantidade: Number(m[3]), total: num(m[4]),
        };
        if (cent(v.valor_unitario * v.quantidade) !== cent(v.total))
          r.avisos.push(`Lote ${v.lote}: ${v.quantidade} × R$ ${m[2]} não dá R$ ${m[4]}.`);
        r.vendas.push(v);
        cat.q += v.quantidade; cat.v += v.total; ev.q += v.quantidade; ev.v += v.total;
      } else {
        pend.push(l);
      }
    } else if (secao === "usuarios") {
      let m: RegExpExecArray | null;
      if (RE.cabForma.test(l)) { if (pend.length) vendedor = pend[pend.length - 1].replace(/^[^\p{L}\p{N}]+/u, "").trim(); pend = []; usu = 0; } // o PDF real põe "👤 " antes do nome
      else if ((m = RE.subtotalUsuario.exec(l))) {
        if (cent(usu) !== cent(num(m[1]))) r.avisos.push(`Subtotal de ${vendedor}: lido R$ ${m[1]}, somado R$ ${brl(usu)}.`);
      } else if ((m = RE.totalGeralValor.exec(l))) r.financial_total = num(m[1]);
      else if ((m = RE.linhaValor.exec(l)) && vendedor) {
        r.pagamentos.push({ vendedor, forma: m[1], valor: num(m[2]) });
        usu += num(m[2]);
      } else pend.push(l);
    } else if (secao === "consolidado") {
      let m: RegExpExecArray | null;
      if (RE.cabConsolidado.test(l)) continue;
      if ((m = RE.totalGeralValor.exec(l))) r.total_amount = num(m[1]);
      else if ((m = RE.linhaConsolidado.exec(l)))
        r.consolidado.push({ forma: m[1], parcelas: m[2] === "-" ? null : parseInt(m[2]), valor: num(m[3]) });
    }
  }

  // conferências finais entre seções
  const soma = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
  const sv = soma(r.vendas.map((v) => v.total)), sp = soma(r.pagamentos.map((p) => p.valor)), sc = soma(r.consolidado.map((c) => c.valor));
  if (r.event_total != null && cent(sv) !== cent(r.event_total)) r.avisos.push(`Total Geral de eventos R$ ${brl(r.event_total)}, somado R$ ${brl(sv)}.`);
  if (r.financial_total != null && cent(sp) !== cent(r.financial_total)) r.avisos.push(`Total Geral por usuário R$ ${brl(r.financial_total)}, somado R$ ${brl(sp)}.`);
  if (r.total_amount != null && cent(sc) !== cent(r.total_amount)) r.avisos.push(`Total Geral do consolidado R$ ${brl(r.total_amount)}, somado R$ ${brl(sc)}.`);
  if (!r.period_start) r.avisos.push("Não encontrei o período do relatório.");
  // total que não foi lido não pode passar como "confere"
  if (r.vendas.length && r.financial_total == null) r.avisos.push("Não encontrei o Total Geral de Vendas por Usuário: a lista de vendedores pode estar incompleta.");
  if (r.vendas.length && r.total_amount == null) r.avisos.push("Não encontrei o Total Geral do Consolidado por Forma de Pagamento.");
  return r;
}
