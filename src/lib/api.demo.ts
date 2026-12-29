// Preview navegável: dados de EXEMPLO gerados aqui, nada é salvo nem vem do Point. Usado só no build:demo.
import type { Api, Check, Closing, Importacao, Me, Operacao, PagamentoEventoRow, PagamentoRow, Pendente, UsuarioRow, VendaRow, Vendedor } from "./types";
import { hojeISO, somaDias } from "./format";

let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const int = (a: number, b: number) => Math.floor(a + rnd() * (b - a + 1));

const EVENTOS: { op: Operacao; nome: string; setor: string; cats: [string, string[], number][] }[] = [
  { op: "PRECAJU", nome: "CAMAROTE AJU SEXTA (13/11)", setor: "VALE ABADA", cats: [["INGRESSO", ["4º LOTE CAMAROTE AJU SEX MEIA", "4º LOTE CAMAROTE AJU SEX SOLIDARIA", "4º LOTE CAMAROTE AJU SEX INTEIRA"], 400], ["PACOTE", ["2º LOTE PACOTE CAMAROTE AJU SEX MEIA"], 290]] },
  { op: "PRECAJU", nome: "CAMAROTE AJU SABADO (14/11)", setor: "VALE ABADA", cats: [["INGRESSO", ["5º LOTE CAMAROTE AJU SAB MEIA", "5º LOTE CAMAROTE AJU SAB SOLIDARIA"], 350], ["COMBO", ["1º LOTE COMBO CAM.AJU SAB + CAM.AJU DOM MEIA"], 295]] },
  { op: "PRECAJU", nome: "CAMAROTE AJU DOMINGO (15/11)", setor: "VALE ABADA", cats: [["INGRESSO", ["5º LOTE CAMAROTE AJU DOM MEIA", "5º LOTE CAMAROTE AJU DOM SOLIDARIA"], 350]] },
  { op: "PRECAJU", nome: "BLOCO VUMBORA SABADO (14/11)", setor: "VALE ABADA", cats: [["INGRESSO", ["5º LOTE BLOCO VUMBORA 14/11"], 640], ["PACOTE", ["3º LOTE PACOTE VUMBORA 14/11"], 500]] },
  { op: "PRECAJU", nome: "BLOCO VEM COM O GIGANTE LEO", setor: "VALE ABADA", cats: [["INGRESSO", ["5º LOTE BLOCO VEM COM O GIGANTE LEO SANTANA"], 380], ["COMBO", ["2º COMBO BLOCO DO GIGANTE + BLOCO DA TORCIDA"], 320]] },
  { op: "PRECAJU", nome: "BLOCO COM AMOR IVETE SANGALO", setor: "VALE ABADA", cats: [["INGRESSO", ["5º LOTE BLOCO COM AMOR IVETE SANGALO"], 420]] },
  { op: "SHOWS", nome: "paGGodin - Léo Santana", setor: "ARENA", cats: [["MEIA", ["2º LOTE ARENA MEIA"], 120], ["SOLIDARIA", ["2º LOTE ARENA SOLIDARIA"], 140], ["INTEIRA", ["2º LOTE ARENA INTEIRA"], 240]] },
  { op: "SHOWS", nome: "PRÉ-RÉVEILLON COM AMOR", setor: "SETOR UNICO", cats: [["MEIA", ["LOTE PROMOCIONAL SETOR UNICO MEIA"], 90], ["BLACK FRIDAY", ["INGRESSO BLACK FRIDAY PRÉ-RÉVEILLON"], 75]] },
];
const tipo = (lote: string, cat: string) => ["MEIA", "INTEIRA", "SOLIDARIA"].find((t) => new RegExp(`\\b${t}\\b`).test(lote)) ?? cat;

const GRUPOS = [
  { code: "VENDEDORES_LOJA", name: "Vendedores Loja", ordem: 1 }, { code: "COMISSARIOS", name: "Comissários", ordem: 2 },
  { code: "BILHETERIA", name: "Bilheteria", ordem: 3 }, { code: "VENDAS_WEB", name: "Vendas Web", ordem: 4 }, { code: "PDV_EXTERNOS", name: "PDVs Externos", ordem: 5 },
];
let n = 0;
const vend = (name: string, group_code: string, aliases: string[] = [], fixo = false): Vendedor =>
  ({ id: `v${++n}`, name, group_code, fixo, active: true, aliases: aliases.map((a) => ({ id: `a${++n}`, alias: a })) });
const VENDEDORES: Vendedor[] = [
  vend("Eric Silva", "VENDEDORES_LOJA"), vend("Rafael Santos", "VENDEDORES_LOJA"), vend("Leilane", "VENDEDORES_LOJA", ["LEILANE - PRECAJU"]), vend("Shirley Santana", "VENDEDORES_LOJA"),
  vend("Carlos Maynard", "COMISSARIOS"), vend("Daniel Araujo", "COMISSARIOS"), vend("Diego Leite", "COMISSARIOS"), vend("Edson Macedo", "COMISSARIOS"),
  vend("Iasmim Andrade", "COMISSARIOS"), vend("Juliana Koch", "COMISSARIOS"),
  vend("BILHETERIAGLAUCIA", "BILHETERIA"), vend("VENDAS WEB", "VENDAS_WEB", [], true),
];
const FORMAS = [["Credito Parcelado", "CREDITO"], ["Credito a Vista", "CREDITO"], ["Cartao Debito", "DEBITO"], ["PIX", "PIX"], ["DINHEIRO", "DINHEIRO"], ["Boleto", "BOLETO"]] as const;

const hoje = hojeISO();
const DIAS = Array.from({ length: 21 }, (_, i) => somaDias(hoje, -21 + i));
const vendas: VendaRow[] = [];
const pagamentos: PagamentoRow[] = [];
const importacoes: Importacao[] = [];
const pendentes: Pendente[] = [];

for (const data of DIAS) {
  for (const op of ["PRECAJU", "SHOWS"] as Operacao[]) {
    let totalEv = 0;
    for (const e of EVENTOS.filter((x) => x.op === op))
      for (const [cat, lotes, preco] of e.cats)
        for (const lote of lotes) {
          const q = int(0, op === "PRECAJU" ? 40 : 25);
          if (!q) continue;
          const vu = preco + (lote.includes("SOLIDARIA") ? 10 : 0);
          vendas.push({ data, operacao: op, evento: e.nome, setor: e.setor, categoria: cat, lote, tipo: tipo(lote, cat), valor_unitario: vu, quantidade: q, total: q * vu });
          totalEv += q * vu;
        }
    // distribui o total entre vendedores; um dia tem divergência de propósito para mostrar a tela
    const divergencia = data === DIAS[DIAS.length - 3] && op === "PRECAJU" ? 2920 : 0;
    let resto = totalEv + divergencia;
    const ativos = VENDEDORES.filter((v) => op === "PRECAJU" || v.group_code !== "COMISSARIOS").filter(() => rnd() > 0.25);
    const nomes = [...ativos.map((v) => v.aliases[0]?.alias ?? v.name.toUpperCase()), ...(data === DIAS[DIAS.length - 1] && op === "PRECAJU" ? ["HIGOR PRECAJU"] : [])];
    nomes.forEach((nome, i) => {
      const parte = i === nomes.length - 1 ? resto : Math.round((resto / (nomes.length - i)) * (0.6 + rnd() * 0.8) / 10) * 10;
      resto -= parte;
      let r2 = parte;
      const formas = FORMAS.filter((_, j) => j === 0 || rnd() > 0.45);
      formas.forEach(([raw, forma], j) => {
        const v = j === formas.length - 1 ? r2 : Math.round(r2 * (0.3 + rnd() * 0.4) / 10) * 10;
        r2 -= v;
        const sv = VENDEDORES.find((x) => x.name.toUpperCase() === nome || x.aliases.some((a) => a.alias === nome));
        if (v) pagamentos.push({ data, operacao: op, seller_id: sv?.id ?? null, vendedor: sv?.name ?? nome, seller_name_raw: nome, group_code: sv?.group_code ?? null, forma, forma_raw: raw, valor: v });
      });
    });
    const fin = pagamentos.filter((p) => p.data === data && p.operacao === op).reduce((a, p) => a + p.valor, 0);
    const tev = vendas.filter((v) => v.data === data && v.operacao === op).reduce((a, v) => a + v.total, 0);
    importacoes.push({
      id: `i-${data}-${op}`, file_name: `relatorio-${data}.pdf`, operacao: op, evento: null, period_start: data, period_end: data,
      imported_at: `${somaDias(data, 1)}T00:07:00-03:00`, status: "processado", total_quantity: vendas.filter((v) => v.data === data && v.operacao === op).reduce((a, v) => a + v.quantidade, 0),
      total_amount: fin, event_total: tev, financial_total: fin, validation_status: Math.round((fin - tev) * 100) === 0 ? "ok" : "divergente",
      validation_difference: fin - tev, consolidado: null, parse_warnings: [],
    });
  }
}
pendentes.push({ nome: "HIGOR PRECAJU", ocorrencias: pagamentos.filter((p) => p.seller_name_raw === "HIGOR PRECAJU").length,
  valor: pagamentos.filter((p) => p.seller_name_raw === "HIGOR PRECAJU").reduce((a, p) => a + p.valor, 0), ultima_data: DIAS[DIAS.length - 1] });

// vendedor × evento: cada pagamento dividido pelos eventos do dia na proporção das vendas (o último leva o resto)
const pagamentosEventos: PagamentoEventoRow[] = [];
for (const p of pagamentos) {
  const evs = [...new Set(vendas.filter((v) => v.data === p.data && v.operacao === p.operacao).map((v) => v.evento))]
    .map((e) => ({ e, t: vendas.filter((v) => v.data === p.data && v.operacao === p.operacao && v.evento === e).reduce((a, v) => a + v.total, 0) }));
  const tot = evs.reduce((a, x) => a + x.t, 0);
  let resto = p.valor;
  evs.forEach(({ e, t }, i) => {
    const v = i === evs.length - 1 ? resto : Math.round((p.valor * t) / tot / 10) * 10;
    resto -= v;
    if (v) pagamentosEventos.push({ data: p.data, operacao: p.operacao, evento: e, seller_id: p.seller_id, vendedor: p.vendedor,
      seller_name_raw: p.seller_name_raw, group_code: p.group_code, forma: p.forma, valor: v });
  });
}

const closings: Closing[] = [];
const checks = new Map<string, Check[]>();
const ME: Me = { id: "u1", nome: "Eric Filipe", login: "eric", email: "epilif.cire@gmail.com", papel: "master" };
const usuarios: UsuarioRow[] = [
  { id: "u1", nome: "Eric Filipe", login: "eric", email: "epilif.cire@gmail.com", papel: "master", ativo: true },
  { id: "u2", nome: "Financeiro", login: "financeiro", email: null, papel: "financeiro", ativo: true },
  { id: "u3", nome: "RH", login: "rh", email: null, papel: "rh", ativo: true },
];
let logado = false;
const ouvintes: ((l: boolean) => void)[] = [];
const espera = <T,>(v: T) => new Promise<T>((r) => setTimeout(() => r(structuredClone(v)), 250));
const chave = (d: string, o: string) => `${d}|${o}`;

export const api: Api = {
  modoDemo: true,
  async entrar() { logado = true; return null; },
  async sair() { logado = false; ouvintes.forEach((f) => f(false)); },
  async sessaoAtiva() { return logado; },
  aoMudarSessao(cb) { ouvintes.push(cb); return () => ouvintes.splice(ouvintes.indexOf(cb), 1); },
  me: () => espera(ME),
  async trocarMinhaSenha() {},
  // recuperar senha no preview: qualquer login recebe o código 123456 (nada é enviado)
  async pedirCodigo() { await espera(null); },
  async verificarCodigo(_l, c) { await espera(null); if (c !== "123456") throw new Error("Código incorreto. No preview, use 123456."); },
  async confirmarCodigo() { await espera(null); },
  // duas etapas no preview: código 123456; o QR é só ilustração
  async etapaAberta() { return null; },
  async confirmarEtapa(c) { if (c.replace(/\D/g, "") !== "123456") throw new Error("Código incorreto ou já usado. Espere o próximo código."); },
  async iniciarDuasEtapas() { return { endereco: "otpauth://totp/Point%20Analytics:preview?secret=PREVIEW&issuer=Point%20Analytics", chave: "PREVIEWPREVIEWPREVIEW", svg: "" }; },
  async ativarDuasEtapas(c) { if (c !== "123456") throw new Error("Código incorreto. No preview, use 123456."); return ["ABCDE-FGHJK", "MNPQR-STUVW", "XYZ23-45678", "9ABCD-EFGHJ", "KMNPQ-RSTUV", "WXYZ2-34567", "89ABC-DEFGH", "JKMNP-QRSTU"]; },
  duasEtapas: () => espera({ ativo: false, reserva: 0, modo: "opcional" as const, cadastrados: [] }),
  async zerarDuasEtapas() {},
  vendas: (ini, fim) => espera(vendas.filter((v) => v.data >= ini && v.data <= fim)),
  pagamentos: (data, op) => espera(pagamentos.filter((p) => p.data === data && p.operacao === op)),
  pagamentosEventos: (data, op) => espera(pagamentosEventos.filter((p) => p.data === data && p.operacao === op)),
  grupos: () => espera(GRUPOS),
  vendedores: () => espera(VENDEDORES),
  async salvarVendedor(v) {
    const ex = VENDEDORES.find((x) => x.id === v.id);
    if (ex) { Object.assign(ex, v); return ex.id; }
    const novo = vend(v.name, v.group_code); novo.active = v.active; VENDEDORES.push(novo); return novo.id;
  },
  async adicionarAlias(id, alias) { const a = { id: `a${++n}`, alias }; VENDEDORES.find((v) => v.id === id)?.aliases.push(a); return a.id; },
  async removerAlias(id) { VENDEDORES.forEach((v) => (v.aliases = v.aliases.filter((a) => a.id !== id))); },
  nomesPendentes: () => espera(pendentes),
  async classificarNome(nome, id) {
    const v = VENDEDORES.find((x) => x.id === id)!;
    if (v.name.toUpperCase() !== nome.toUpperCase()) v.aliases.push({ id: `a${++n}`, alias: nome });
    pagamentos.filter((p) => p.seller_name_raw === nome).forEach((p) => Object.assign(p, { seller_id: v.id, vendedor: v.name, group_code: v.group_code }));
    pendentes.splice(pendentes.findIndex((p) => p.nome === nome), 1);
  },
  fechamento: (d, o) => espera({ closing: closings.find((c) => c.date === d && c.operacao === o) ?? null, checks: checks.get(chave(d, o)) ?? [] }),
  async marcarConferido(d, o, id, checked) {
    if (!closings.some((c) => c.date === d && c.operacao === o))
      closings.push({ id: chave(d, o), date: d, operacao: o, status: "aberto", event_total: null, financial_total: null, difference: null, closed_at: null });
    const l = (checks.get(chave(d, o)) ?? []).filter((c) => c.seller_id !== id);
    l.push({ seller_id: id, checked, checked_at: new Date().toISOString(), checked_by_nome: ME.nome });
    checks.set(chave(d, o), l);
  },
  async fecharDia(d, o) {
    let c = closings.find((x) => x.date === d && x.operacao === o);
    if (!c) closings.push((c = { id: chave(d, o), date: d, operacao: o, status: "aberto", event_total: null, financial_total: null, difference: null, closed_at: null }));
    Object.assign(c, { status: "fechado", closed_at: new Date().toISOString() });
  },
  async reabrirDia(d, o) { const c = closings.find((x) => x.date === d && x.operacao === o); if (c) Object.assign(c, { status: "aberto", closed_at: null }); },
  importacoes: (ini, fim) => espera(importacoes.filter((i) => i.period_start <= fim && i.period_end >= ini).reverse()),
  async importar() { throw new Error("No preview nada é gravado. No app real o PDF é lido e importado aqui."); },
  linkPdf: () => "#",
  async excluirImportacao(imp) { importacoes.splice(importacoes.indexOf(importacoes.find((i) => i.id === imp.id)!), 1); },
  usuarios: () => espera(usuarios),
  async criarUsuario(nome, login, email, papel) { usuarios.push({ id: `u${++n}`, nome, login, email: email || (login.includes("@") ? login : null), papel, ativo: true }); return "482913"; },
  async editarUsuario(id, nome, email, papel, ativo) { Object.assign(usuarios.find((u) => u.id === id)!, { nome, email: email || null, papel, ativo }); },
  async trocarSenha() { return "175204"; },
};
