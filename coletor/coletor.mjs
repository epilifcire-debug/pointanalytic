// Coletor do Point Analytics.
// Entra no Point do Ingresso Admin, filtra UM dia, abre Vendas → Múltiplos Eventos Detalhado (sem cortesias),
// marca os eventos da operação (Pré-Caju ou Shows), gera o relatório, salva o PDF (com texto) numa pasta por mês
// e envia ao Point Analytics, que lê e confere os totais.
//
//   npm run diario                         → ontem, as duas operações
//   npm run historico -- 2026-04-13         → de 13/04/2026 até ontem
//   npm run historico -- 2026-09-08 2026-10-12
//   npm run enviar -- 2026-04-13 2026-04-30 → só envia PDFs que já estão na pasta
// Opções: --op=PRECAJU (ou SHOWS) · --sem-envio · --forcar (gera de novo mesmo se o PDF já existe) · --sem-eventos
//
// Depois do relatório geral do dia, gera um relatório por evento que teve venda (o mesmo relatório com um evento só
// marcado): é ele que diz quanto cada vendedor vendeu em cada evento. --sem-eventos pula essa parte.
//
// Login, chave de cortesia e seleção de eventos vêm do lote-monitor (já em produção no mesmo admin).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseRelatorio } from "../src/lib/parser.ts";

const DIR = path.dirname(fileURLToPath(import.meta.url));
try { process.loadEnvFile(path.join(DIR, ".env")); } catch { /* sem .env: usa as variáveis do sistema */ }

const C = {
  url: (process.env.ADMIN_URL || "https://adm.pointdoingresso.com.br").replace(/\/$/, ""),
  user: process.env.ADMIN_USER, pass: process.env.ADMIN_PASS, year: process.env.ADMIN_YEAR || String(new Date().getFullYear()),
  pa: (process.env.PA_URL || "").replace(/\/$/, ""), paLogin: process.env.PA_LOGIN, paSenha: process.env.PA_SENHA,
  pasta: path.resolve(DIR, process.env.PASTA_RELATORIOS || "relatorios"),
  headless: process.env.HEADLESS !== "false",
  pausa: Number(process.env.PAUSA_ENTRE_DIAS_MS || 8000),
  chrome: process.env.CHROME_PATH || process.env.PUPPETEER_EXECUTABLE_PATH,
};
const EVENTOS = JSON.parse(fs.readFileSync(path.join(DIR, process.env.EVENTOS_JSON || "eventos.json"), "utf8"));
const LOGS = path.join(DIR, "logs");
fs.mkdirSync(LOGS, { recursive: true });

const URL_SELECAO = "/Reports/VendasEventosDetalhados/";
const MESES = ["janeiro", "fevereiro", "marco", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const log = (...a) => console.log(`[${new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}]`, ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const norm = (s) => (s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
const br = (iso) => iso.split("-").reverse().join("/");
const hojeSP = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
const somaDias = (iso, n) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
// relatorios/SHOWS/2026/12-dezembro/26/relatorio-2026-12-26.pdf (geral) e relatorio-2026-12-26--evento.pdf (cada evento)
const pastaMes = (op, iso) => { const [a, m] = iso.split("-"); return path.join(C.pasta, op, a, `${m}-${MESES[Number(m) - 1]}`); };
export const caminhoPdf = (op, iso) => path.join(pastaMes(op, iso), iso.slice(8), `relatorio-${iso}.pdf`);
// Versões até 1.1.1 salvavam direto na pasta do mês: o arquivo antigo é movido para a pasta do dia ao ser usado.
function arrumar(arquivo) {
  const antigo = path.join(path.dirname(path.dirname(arquivo)), path.basename(arquivo));
  if (!fs.existsSync(arquivo) && fs.existsSync(antigo)) { fs.mkdirSync(path.dirname(arquivo), { recursive: true }); fs.renameSync(antigo, arquivo); }
  return arquivo;
}
// nome de arquivo seguro no Windows: "PRÉ-RÉVEILLON COM AMOR" → "pre-reveillon-com-amor"
export const slug = (s) => norm(s).replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "evento";
// O PDF real põe um ícone antes do nome do evento ("🎟 paGGodin - Léo Santana"); o cartão do admin não tem.
const semIcone = (s) => norm(s).replace(/^[^\p{L}\p{N}]+/u, "");
export const cartaoDoEvento = (cartoes, nome) => {
  const n = semIcone(nome);
  return cartoes.find((c) => semIcone(c) === n) ?? cartoes.find((c) => n.startsWith(semIcone(c)) || semIcone(c).startsWith(n));
};
export const caminhoPdfEvento = (op, iso, evento) => caminhoPdf(op, iso).replace(/\.pdf$/, `--${slug(evento)}.pdf`);

// ---------------------------------------------------------------- navegador
function acharNavegador() {
  const cands = [
    C.chrome,
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    "/usr/bin/google-chrome-stable", "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser",
  ];
  const exe = cands.find((p) => p && fs.existsSync(p));
  if (!exe) throw new Error("Chrome/Edge não encontrado. Defina CHROME_PATH no .env.");
  return exe;
}

async function dump(page, nome) {
  try {
    await page.screenshot({ path: path.join(LOGS, `${nome}.png`), fullPage: true });
    fs.writeFileSync(path.join(LOGS, `${nome}.html`), await page.content());
  } catch { /* só diagnóstico */ }
}

async function clicarPorTexto(page, texto, { escopo = "a,button,li,span,label,div[role=button]", exato = false } = {}) {
  return page.evaluate((alvo, escopo, exato) => {
    const n = (s) => (s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
    const els = [...document.querySelectorAll(escopo)].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; });
    const m = els.filter((e) => (exato ? n(e.textContent || e.value) === alvo : n(e.textContent || e.value).includes(alvo)))
      .sort((a, b) => n(a.textContent).length - n(b.textContent).length)[0];
    if (!m) return false;
    m.scrollIntoView({ block: "center" });
    m.click();
    return true;
  }, norm(texto), escopo, exato);
}

async function login(page) {
  log("Entrando no admin...");
  await page.goto(C.url, { waitUntil: "networkidle2", timeout: 60000 });
  if (!(await page.$("input[type=password]"))) return log("Sessão já ativa.");
  const userSel = "input[type=text], input[name*=user i], input[name*=login i]";
  await page.click(userSel, { clickCount: 3 });
  await page.type(userSel, C.user, { delay: 30 });
  await page.type("input[type=password]", C.pass, { delay: 30 });
  if (await page.$("select")) await page.select("select", C.year).catch(() => {});
  await Promise.all([
    page.waitForNavigation({ waitUntil: "networkidle2", timeout: 60000 }).catch(() => {}),
    clicarPorTexto(page, "entrar", { escopo: "button,input[type=submit],a" }).then(async (ok) => { if (!ok) await page.keyboard.press("Enter"); }),
  ]);
  if (await page.$("input[type=password]")) { await dump(page, "erro-login"); throw new Error("Login no admin falhou (veja logs/erro-login.png). Confira ADMIN_USER/ADMIN_PASS/ADMIN_YEAR."); }
  log("Login OK");
}

// Período do topo do admin (campos "De"/"à" + Filtrar), aplicado na própria página do relatório.
// A raiz do admin sempre mostra o login, por isso não voltamos para ela.
async function aplicarPeriodo(page, iso) {
  const d = br(iso);
  const url = new URL(URL_SELECAO, C.url).href;
  await page.goto(url, { waitUntil: "networkidle2", timeout: 60000 });
  if (await page.$("input[type=password]")) { await login(page); await page.goto(url, { waitUntil: "networkidle2", timeout: 60000 }); }
  const ok = await page.evaluate((valor) => {
    let ini = document.querySelector('input[name="dtIni"], input#dtIni');
    let fim = document.querySelector('input[name="dtFim"], input#dtFim');
    if (!ini || !fim) {
      // Sem nome conhecido: os dois primeiros campos com data dd/mm/aaaa (De, à).
      const datas = [...document.querySelectorAll("input")].filter((i) => /^\d{2}\/\d{2}\/\d{4}$/.test(i.value.trim()));
      [ini, fim] = datas;
    }
    if (!ini || !fim) return false;
    for (const el of [ini, fim]) {
      el.removeAttribute("readonly");
      el.value = valor;
      for (const ev of ["input", "change", "keyup", "blur"]) el.dispatchEvent(new Event(ev, { bubbles: true }));
      if (window.jQuery) window.jQuery(el).val(valor).trigger("input").trigger("change").trigger("blur");
    }
    return ini.value === valor && fim.value === valor;
  }, d);
  if (!ok) { await dump(page, "erro-periodo"); throw new Error('Não achei ou não consegui preencher os campos de data "De"/"à" (veja logs/erro-periodo.png).'); }
  await Promise.all([
    page.waitForNavigation({ waitUntil: "networkidle2", timeout: 30000 }).catch(() => {}),
    clicarPorTexto(page, "filtrar", { escopo: "button,input[type=submit],input[type=button],a", exato: true }).then((c) => { if (!c) throw new Error('Botão "Filtrar" não encontrado.'); }),
  ]);
  await sleep(1500);
  if (/Server Error in/i.test(await page.evaluate(() => document.body.innerText))) {
    await dump(page, "erro-periodo");
    throw new Error("O admin recusou o filtro de datas (Server Error).");
  }
  log(`Período filtrado: ${d} a ${d}`);
}

// Chave "Sem/Com Cortesia": o fechamento usa o relatório SEM cortesias.
async function ajustarCortesia(page, ligada) {
  const achar = () => page.evaluate(() => {
    const n = (s) => (s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
    const vis = (e) => { if (!e) return false; const r = e.getBoundingClientRect(); const st = getComputedStyle(e); return r.width > 0 && r.height > 0 && st.visibility !== "hidden" && st.display !== "none"; };
    document.querySelectorAll("[data-bot-cortesia],[data-bot-click]").forEach((e) => { e.removeAttribute("data-bot-cortesia"); e.removeAttribute("data-bot-click"); });
    const achados = [...document.querySelectorAll("input[type=checkbox]")].map((i) => {
      const lab = i.id ? document.querySelector(`label[for="${i.id}"]`) : null;
      const avo = i.parentElement?.parentElement;
      const txt = n([lab?.textContent, i.closest("label")?.textContent, i.parentElement?.textContent,
        avo && avo.textContent.length < 80 ? avo.textContent : "", i.name, i.id, i.getAttribute("title"), i.getAttribute("aria-label")].join(" "));
      return { i, txt };
    }).filter((x) => x.txt.includes("cortesia")).sort((a, b) => a.txt.length - b.txt.length);
    if (!achados.length) return null;
    const { i } = achados[0];
    i.setAttribute("data-bot-cortesia", "1");
    const lab = i.id ? document.querySelector(`label[for="${i.id}"]`) : null;
    const pequeno = (e) => { const r = e.getBoundingClientRect(); return r.width <= 260 && r.height <= 90; };
    const alvo = [i, lab, i.closest("label"), i.parentElement, i.parentElement?.parentElement, i.nextElementSibling].find((e) => e && vis(e) && pequeno(e));
    if (alvo) alvo.setAttribute("data-bot-click", "1");
    return { marcado: i.checked };
  });
  let info = await achar();
  if (!info) { await dump(page, "diag-cortesia"); throw new Error('Não encontrei a chave "Sem/Com Cortesia" (veja logs/diag-cortesia.png).'); }
  if (info.marcado === ligada) return;
  const h = await page.$('[data-bot-click="1"]');
  if (h) await h.click().catch(() => {}); else await page.evaluate(() => document.querySelector('[data-bot-cortesia="1"]')?.click());
  await page.waitForNetworkIdle({ idleTime: 800, timeout: 8000 }).catch(() => {});
  await sleep(800);
  info = await achar();
  if (info && info.marcado !== ligada) {
    await page.evaluate((v) => { const i = document.querySelector('[data-bot-cortesia="1"]'); if (i) { i.checked = v; i.dispatchEvent(new Event("change", { bubbles: true })); } }, ligada);
    await sleep(800);
    info = await achar();
  }
  if (!info || info.marcado !== ligada) { await dump(page, "diag-cortesia"); throw new Error(`Não consegui deixar a chave em "${ligada ? "Com" : "Sem"} Cortesia".`); }
  log(`Chave em "${ligada ? "Com" : "Sem"} Cortesia" ✓`);
}

const contarSelecionados = (page) => page.evaluate(() => { const m = document.body.innerText.match(/(\d+)\s*selecionados?/i); return m ? Number(m[1]) : null; });

async function selecionarEventoNaLista(page, nome, marcar = true) {
  const tentar = () => page.evaluate((alvo) => {
    const n = (s) => (s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
    const vis = (e) => { if (!e) return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    document.querySelectorAll("[data-bot-ev],[data-bot-evclick]").forEach((e) => { e.removeAttribute("data-bot-ev"); e.removeAttribute("data-bot-evclick"); });
    const cards = [];
    for (const i of document.querySelectorAll("input[type=checkbox]")) {
      let c = i.parentElement, cont = null;
      for (let k = 0; k < 5 && c; k++, c = c.parentElement) {
        const t = (c.textContent || "").replace(/\s+/g, " ").trim(); // o admin real tem muita indentação no HTML
        if (t.length > 4 && t.length < 160 && /\d{2}\/\d{2}\/\d{4}/.test(t)) { cont = c; break; }
      }
      if (cont && vis(cont)) cards.push({ i, cont, txt: n(cont.textContent), nome: n(cont.querySelector("strong")?.textContent) });
    }
    const m = cards.find((x) => x.nome === alvo) // nome exato primeiro
      || cards.filter((x) => x.txt.includes(alvo)).sort((a, b) => (b.txt.startsWith(alvo) - a.txt.startsWith(alvo)) || (a.txt.length - b.txt.length))[0];
    if (!m) return null;
    m.i.setAttribute("data-bot-ev", "1");
    const lab = m.i.id ? document.querySelector(`label[for="${m.i.id}"]`) : null;
    const clique = [m.i.closest(".evento-card"), m.i, lab, m.i.closest("label"), m.cont].find((e) => e && vis(e));
    if (clique) clique.setAttribute("data-bot-evclick", "1");
    return { marcado: m.i.checked };
  }, norm(nome));

  let info = await tentar();
  if (!info) { // pode estar em outra página da lista
    const paginas = await page.evaluate(() => [...document.querySelectorAll(".pagination a, .pagination li")].map((e) => e.textContent.trim()).filter((t) => /^\d+$/.test(t)));
    for (const p of [...new Set(paginas)]) {
      await clicarPorTexto(page, p, { escopo: ".pagination a", exato: true });
      await sleep(800);
      if ((info = await tentar())) break;
    }
  }
  if (!info) return false;
  if (info.marcado !== marcar) {
    const h = await page.$('[data-bot-evclick="1"]');
    if (h) await h.click().catch(() => {}); else await page.evaluate(() => document.querySelector('[data-bot-ev="1"]')?.click());
    await sleep(500);
  }
  const estado = () => page.evaluate(() => !!document.querySelector('[data-bot-ev="1"]')?.checked);
  if ((await estado()) !== marcar) { await page.evaluate(() => document.querySelector('[data-bot-ev="1"]')?.click()); await sleep(500); }
  return (await estado()) === marcar;
}

// nomes = ["*"]: "Selecionar Todos" e depois desmarca os de `excluir` (outras operações + _excluir do eventos.json)
async function gerarRelatorio(page, nomes, excluir = []) {
  await page.goto(new URL(URL_SELECAO, C.url).href, { waitUntil: "networkidle2", timeout: 45000 });
  await ajustarCortesia(page, false);
  await page.waitForFunction(() => document.querySelectorAll("input[type=checkbox]").length > 2, { timeout: 15000 }).catch(() => {});
  await sleep(600);
  await clicarPorTexto(page, "limpar", { escopo: "button,a" });
  await sleep(500);
  const buscar = async (txt) => {
    const b = await page.$('#filtroEventos, input[placeholder*="buscar evento" i]');
    if (!b) return;
    await b.click({ clickCount: 3 }).catch(() => {});
    await page.keyboard.press("Backspace");
    if (txt) await b.type(txt, { delay: 20 });
    await sleep(800);
  };
  if (nomes[0] === "*") {
    await buscar("");
    if (!(await clicarPorTexto(page, "selecionar todos", { escopo: "button,a" }))) throw new Error('Botão "Selecionar Todos" não encontrado.');
    await sleep(800);
    for (const nome of excluir) { await buscar(nome); await selecionarEventoNaLista(page, nome, false); } // quem não está na lista é ignorado
    await buscar("");
    const qtd = await contarSelecionados(page);
    if (qtd === 0) { await dump(page, "erro-selecao"); throw new Error("Nenhum evento ficou marcado depois de Selecionar Todos."); }
    log(`Todos os eventos marcados, menos ${excluir.length} da exclusão: ${qtd ?? "?"} selecionados`);
  } else {
  let faltou = [];
  for (const nome of nomes) { await buscar(nome); if (!(await selecionarEventoNaLista(page, nome))) faltou.push(nome); }
  if (faltou.length) { // plano B sem busca, percorrendo as páginas
    const resto = faltou; faltou = [];
    for (const nome of resto) { await buscar(""); if (!(await selecionarEventoNaLista(page, nome))) faltou.push(nome); }
  }
  const qtd = await contarSelecionados(page);
  if (faltou.length || (qtd != null && qtd !== nomes.length)) {
    await dump(page, "erro-selecao");
    throw new Error(faltou.length ? `Evento(s) não encontrado(s) no admin: ${faltou.join(" | ")}. Confira o nome em eventos.json.`
      : `Selecionados na tela: ${qtd} de ${nomes.length}. Confira se há nome repetido em eventos.json.`);
  }
  log(`Eventos marcados: ${qtd ?? nomes.length} de ${nomes.length}`);
  await buscar("");
  }
  await Promise.all([
    page.waitForNavigation({ waitUntil: "networkidle2", timeout: 60000 }).catch(() => null),
    clicarPorTexto(page, "gerar relatorio", { escopo: "button,a,input[type=submit],input[type=button]" }).then((c) => { if (!c) throw new Error('Botão "Gerar Relatório" não encontrado.'); }),
  ]);
  const fim = Date.now() + 60000;
  while (Date.now() < fim && !(await page.evaluate(() => /total\s+geral/i.test(document.body.innerText)).catch(() => false))) await sleep(800);
}

// PDF pelo próprio Chromium (modo impressão): sai com texto, que o Point Analytics consegue ler.
async function salvarPdf(page, arquivo) {
  await page.emulateMediaType("print");
  await sleep(500);
  fs.mkdirSync(path.dirname(arquivo), { recursive: true });
  const tmp = `${arquivo}.parcial`;
  await page.pdf({ path: tmp, format: "A4", printBackground: true, margin: { top: "7mm", bottom: "7mm", left: "7mm", right: "7mm" } });
  await page.emulateMediaType("screen");
  const tam = fs.statSync(tmp).size;
  if (tam < 1500) { fs.rmSync(tmp, { force: true }); throw new Error("O PDF saiu vazio."); }
  fs.renameSync(tmp, arquivo); // só aparece na pasta quando está completo
  return tam;
}

// ---------------------------------------------------------------- leitura e envio
export async function textoDoPdf(dados) {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const doc = await pdfjs.getDocument({ data: new Uint8Array(dados), verbosity: 0 }).promise;
  const linhas = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const { items } = await (await doc.getPage(n)).getTextContent();
    const porY = new Map();
    for (const it of items) {
      if (!it.str?.trim()) continue;
      const y = Math.round(it.transform[5] / 3) * 3;
      if (!porY.has(y)) porY.set(y, []);
      porY.get(y).push({ x: it.transform[4], s: it.str.trim() });
    }
    [...porY.entries()].sort((a, b) => b[0] - a[0]).forEach(([, xs]) => linhas.push(xs.sort((a, b) => a.x - b.x).map((x) => x.s).join(" ")));
  }
  return linhas.join("\n");
}

let cookiePA = "";
async function pa(metodo, rota, corpo) {
  const r = await fetch(C.pa + rota, {
    method: metodo,
    headers: { "Content-Type": "application/json", ...(cookiePA ? { Cookie: cookiePA } : {}) },
    body: corpo ? JSON.stringify(corpo) : undefined,
    signal: AbortSignal.timeout(120000),
  });
  const set = r.headers.get("set-cookie");
  if (set) cookiePA = set.split(";")[0];
  const dados = await r.json().catch(() => ({}));
  return { status: r.status, dados };
}

async function entrarPA() {
  if (!C.pa || !C.paLogin || !C.paSenha) throw new Error("Defina PA_URL, PA_LOGIN e PA_SENHA no .env para enviar ao Point Analytics.");
  const r = await pa("POST", "/api/entrar", { login: C.paLogin, senha: C.paSenha });
  if (r.status !== 200) {
    // mostra o que foi lido do .env sem revelar a senha: o erro mais comum é a senha cortada no "#" ou com aspas/espaço
    const s = C.paSenha;
    log(`Lido do .env → PA_URL=${C.pa} · PA_LOGIN="${C.paLogin}" · PA_SENHA com ${s.length} caracteres` +
      (/^["'`]|["'`]$/.test(s) ? " · começa ou termina com aspas" : "") + (s !== s.trim() ? " · tem espaço no começo/fim" : ""));
    log('Se a senha tem # ou espaço, escreva entre aspas no .env: PA_SENHA="sua#senha"');
    throw new Error(`Login no Point Analytics falhou: ${r.dados.erro ?? r.status}`);
  }
  log("Login no Point Analytics OK");
}

async function lerPdf(arquivo, iso) {
  const buf = fs.readFileSync(arquivo);
  const texto = await textoDoPdf(buf);
  const rel = parseRelatorio(texto);
  if (rel.period_start !== iso || rel.period_end !== iso)
    throw new Error(`O PDF é de ${rel.period_start ?? "?"} a ${rel.period_end ?? "?"}, não do dia ${iso}. O filtro de data não pegou.`);
  return { buf, texto, rel };
}

/** Lê o PDF, confere o dia e envia. Devolve "enviado", "ja-importado" ou "sem-vendas". evento = relatório de um evento só. */
async function enviar(op, iso, arquivo, evento = null) {
  const { buf, texto, rel } = await lerPdf(arquivo, iso);
  if (!rel.vendas.length && !rel.pagamentos.length) return "sem-vendas";
  if (evento && rel.vendas.some((v) => norm(v.evento) !== norm(evento)))
    throw new Error(`O relatório de ${evento} saiu com outro evento junto. Confira o nome em eventos.json.`);
  if (rel.avisos.length) log(`  ${rel.avisos.length} subtotal(is) não bateram; vai como divergência para conferir no app.`);
  const dados = {
    file_name: path.basename(arquivo), operacao: op, evento, raw_text: texto,
    ...Object.fromEntries(["period_start", "period_end", "report_generated_at", "total_quantity", "event_total", "financial_total",
      "total_amount", "vendas", "pagamentos", "consolidado", "avisos"].map((k) => [k, rel[k]])),
  };
  let r = await pa("POST", "/api/importar", { pdf_base64: buf.toString("base64"), dados });
  if (r.status === 401) { await entrarPA(); r = await pa("POST", "/api/importar", { pdf_base64: buf.toString("base64"), dados }); }
  if (r.status === 201) return "enviado";
  if (/já foi importado|Já existe um relatório/i.test(r.dados.erro ?? "")) return "ja-importado";
  throw new Error(`Point Analytics recusou: ${r.dados.erro ?? r.status}`);
}

// ---------------------------------------------------------------- execução
function lerArgs(argv) {
  const [modo = "diario", ...resto] = argv;
  const flags = Object.fromEntries(resto.filter((a) => a.startsWith("--")).map((a) => { const [k, v] = a.slice(2).split("="); return [k, v ?? true]; }));
  const datas = resto.filter((a) => /^\d{4}-\d{2}-\d{2}$/.test(a));
  const ontem = somaDias(hojeSP(), -1);
  const ini = modo === "diario" ? ontem : datas[0];
  const fim = modo === "diario" ? ontem : datas[1] ?? ontem;
  if (!["diario", "historico", "enviar"].includes(modo) || !ini) throw new Error("Uso: node coletor.mjs diario | historico AAAA-MM-DD [AAAA-MM-DD] | enviar AAAA-MM-DD [AAAA-MM-DD]");
  if (fim < ini) throw new Error("A data final é anterior à inicial.");
  const ops = flags.op ? [String(flags.op).toUpperCase()] : Object.keys(EVENTOS).filter((k) => !k.startsWith("_"));
  for (const op of ops) if (!Array.isArray(EVENTOS[op]) || !EVENTOS[op].length) throw new Error(`Sem eventos para ${op} em eventos.json.`);
  return { modo, ini, fim, ops, semEnvio: !!flags["sem-envio"], forcar: !!flags.forcar, semEventos: !!flags["sem-eventos"] };
}

export async function executar(argv = process.argv.slice(2)) {
  const a = lerArgs(argv);
  const coletar = a.modo !== "enviar";
  if (coletar && (!C.user || !C.pass)) throw new Error("Defina ADMIN_USER e ADMIN_PASS no .env.");
  log(`${a.modo}: ${br(a.ini)} a ${br(a.fim)} · ${a.ops.join(" + ")}${a.semEnvio ? " · sem envio" : ""}`);
  const resumo = { gerados: 0, existentes: 0, enviados: 0, jaImportados: 0, semVendas: 0, erros: [],
    eventos: { gerados: 0, existentes: 0, enviados: 0, jaImportados: 0 } };
  if (!a.semEnvio) await entrarPA();

  let browser = null, page = null;
  const abrir = async () => {
    if (page) return page;
    const puppeteer = (await import("puppeteer-core")).default;
    browser = await puppeteer.launch({
      executablePath: acharNavegador(), headless: C.headless ? "new" : false,
      args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu", "--no-first-run", "--mute-audio"],
      defaultViewport: { width: 1600, height: 950 },
    });
    page = await browser.newPage();
    page.setDefaultTimeout(30000);
    await page.setUserAgent(UA);
    await login(page);
    return page;
  };

  // Um relatório por evento que teve venda no geral. O nome do cartão no admin vem do eventos.json.
  const porEvento = async (op, dia, arqGeral) => {
    let eventos;
    try {
      const { rel } = await lerPdf(arqGeral, dia);
      const cartoes = EVENTOS[op][0] === "*" ? rel.eventos.map((e) => semIcone(e.nome)) : EVENTOS[op];
      eventos = rel.eventos.filter((e) => e.total > 0 || e.quantidade > 0).map((e) => ({ nome: e.nome, cartao: cartaoDoEvento(cartoes, e.nome) }));
      const sem = eventos.filter((e) => !e.cartao).map((e) => e.nome);
      if (sem.length) { // os outros eventos seguem
        resumo.erros.push(`${br(dia)} · ${op} · por evento: evento(s) com venda que não estão em eventos.json: ${sem.join(" | ")}`);
        log(`✗ ${br(dia)} · ${op} · por evento: fora do eventos.json: ${sem.join(" | ")}`);
        eventos = eventos.filter((e) => e.cartao);
      }
    } catch (e) {
      resumo.erros.push(`${br(dia)} · ${op} · por evento: ${e.message}`);
      return log(`✗ ${br(dia)} · ${op} · por evento: ${e.message}`);
    }
    for (const ev of eventos) {
      const arq = arrumar(caminhoPdfEvento(op, dia, ev.nome));
      try {
        if (coletar && (a.forcar || !fs.existsSync(arq))) {
          log(`----- ${br(dia)} · ${op} · só ${ev.nome} -----`);
          const p = await abrir();
          await aplicarPeriodo(p, dia);
          await gerarRelatorio(p, [ev.cartao]);
          const tam = await salvarPdf(p, arq);
          resumo.eventos.gerados++;
          log(`✓ PDF do evento salvo (${Math.round(tam / 1024)} KB): ${path.relative(DIR, arq)}`);
          await sleep(C.pausa);
        } else if (fs.existsSync(arq)) {
          resumo.eventos.existentes++;
        } else continue;
        if (!a.semEnvio) {
          const r = await enviar(op, dia, arq, ev.nome);
          if (r === "enviado") { resumo.eventos.enviados++; log(`✓ ${br(dia)} · ${op} · ${ev.nome} enviado ao Point Analytics`); }
          if (r === "ja-importado") resumo.eventos.jaImportados++;
        }
      } catch (e) {
        resumo.erros.push(`${br(dia)} · ${op} · ${ev.nome}: ${e.message}`);
        log(`✗ ${br(dia)} · ${op} · ${ev.nome}: ${e.message}`);
        if (page) await dump(page, `erro-${op}-${dia}-${slug(ev.nome)}`);
      }
    }
  };

  try {
    for (let dia = a.ini; dia <= a.fim; dia = somaDias(dia, 1)) {
      for (const op of a.ops) {
        const arq = arrumar(caminhoPdf(op, dia));
        let geralOk = false; // só faz os por evento se o geral está na pasta e (sem envio, ou já está no app)
        try {
          if (coletar && (a.forcar || !fs.existsSync(arq))) {
            log(`===== ${br(dia)} · ${op} =====`);
            const p = await abrir();
            await aplicarPeriodo(p, dia);
            const excluir = Object.entries(EVENTOS).filter(([k, v]) => k !== op && Array.isArray(v)).flatMap(([, v]) => v).filter((n) => n !== "*");
            await gerarRelatorio(p, EVENTOS[op], excluir);
            const tam = await salvarPdf(p, arq);
            resumo.gerados++;
            log(`✓ PDF salvo (${Math.round(tam / 1024)} KB): ${path.relative(DIR, arq)}`);
            await sleep(C.pausa);
          } else if (fs.existsSync(arq)) {
            resumo.existentes++;
          } else continue; // modo enviar sem PDF na pasta
          geralOk = true;
          if (!a.semEnvio) {
            const r = await enviar(op, dia, arq);
            if (r === "enviado") { resumo.enviados++; log(`✓ ${br(dia)} · ${op} enviado ao Point Analytics`); }
            if (r === "ja-importado") resumo.jaImportados++;
            if (r === "sem-vendas") { resumo.semVendas++; log(`· ${br(dia)} · ${op}: sem vendas no dia`); }
          }
        } catch (e) {
          geralOk = false;
          resumo.erros.push(`${br(dia)} · ${op}: ${e.message}`);
          log(`✗ ${br(dia)} · ${op}: ${e.message}`);
          if (page) await dump(page, `erro-${op}-${dia}`);
        }
        if (geralOk && !a.semEventos) await porEvento(op, dia, arq);
      }
    }
  } finally {
    await browser?.close().catch(() => {});
  }

  log("===== RESUMO =====");
  log(`PDFs gerados: ${resumo.gerados} · já existiam: ${resumo.existentes}`);
  if (!a.semEnvio) log(`Enviados: ${resumo.enviados} · já estavam no app: ${resumo.jaImportados} · sem vendas: ${resumo.semVendas}`);
  if (!a.semEventos) log(`Por evento: ${resumo.eventos.gerados} gerado(s), ${resumo.eventos.existentes} já existia(m)` +
    (a.semEnvio ? "" : `, ${resumo.eventos.enviados} enviado(s), ${resumo.eventos.jaImportados} já no app`));
  if (resumo.erros.length) { log(`Com erro (${resumo.erros.length}):`); resumo.erros.forEach((e) => log(`  ${e}`)); }
  return resumo;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  executar().then((r) => process.exit(r.erros.length ? 1 : 0)).catch((e) => { log("ERRO:", e.message); process.exit(1); });
}
