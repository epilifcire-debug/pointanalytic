// Admin de mentira (telas do Point do Ingresso reproduzidas a partir dos prints e do lote-monitor), só para teste.
// Tem: login com ano (a raiz sempre mostra o login), filtro de período no topo (De/à + Filtrar, sem id), seleção de eventos com busca, paginação e
// chave de cortesia, e o relatório com as três seções (eventos, vendas por usuário e consolidado).
import http from "node:http";
import eventosCfg from "../eventos.json" with { type: "json" };

export const SHOWS = ["NONA NA PRAIA", "paGGodin - Léo Santana", "PRÉ-RÉVEILLON COM AMOR"];
export const EVENTOS = ["TAJJA - EVENTO TESTE 1 PDI 1", ...eventosCfg.PRECAJU, ...SHOWS];
const POR_PAGINA = 12;
const fmt = (n) => n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function criar({ diaSemVendas = null } = {}) {
  const st = { logins: 0, relatorios: [], sessoes: new Map() }; // sid -> { periodo }
  const sid = (req) => /sid=(\w+)/.exec(req.headers.cookie || "")?.[1];
  const sessao = (req) => st.sessoes.get(sid(req));
  const corpo = (req) => new Promise((ok) => { let b = ""; req.on("data", (d) => (b += d)); req.on("end", () => ok(b)); });
  const html = (res, h, code = 200, extra = {}) => { res.writeHead(code, { "Content-Type": "text/html; charset=utf-8", ...extra }); res.end(h); };
  const topo = (s) => `<nav class="navbar"><a>Point do Ingresso Admin</a>
    <form method="post" action="/Home/Filtrar"><input name="De" value="${s.periodo[0]}" readonly>
    <span>à</span><input name="Ate" value="${s.periodo[1]}" readonly><button type="submit">Filtrar</button></form></nav>
    <ul class="sidebar"><li><a href="/">Resumo</a></li><li><a href="#">Vendas</a></li></ul>`;

  // vendas determinísticas pelo dia e pelo evento; total financeiro = total dos eventos
  function relatorio(s, ids) {
    const [ini, fim] = s.periodo;
    const linha = (t) => `<div>${t}</div>`;
    let out = "", qtdGeral = 0, totalGeral = 0;
    const semVendas = diaSemVendas && ini === diaSemVendas;
    for (const id of semVendas ? [] : ids) {
      const nome = EVENTOS[id];
      const q = 3 + ((Number(ini.slice(0, 2)) + id) % 7), vu = 100 + id * 10, t = q * vu;
      out += linha(nome) + linha("VALE ABADA") + linha("INGRESSO")
        + `<table><tr><th>Lote</th><th>Vl Unit (R$)</th><th>Qtd</th><th>Total (R$)</th></tr>
           <tr><td>1º LOTE ${nome} MEIA</td><td>${fmt(vu)}</td><td>${q}</td><td>${fmt(t)}</td></tr>
           <tr><td colspan="2">Subtotal (INGRESSO ):</td><td>${q}</td><td>${fmt(t)}</td></tr></table>`
        + `<table><tr><td>Total Evento ${nome} :</td><td>Qtd: ${q} | R$ ${fmt(t)}</td></tr></table>`;
      qtdGeral += q; totalGeral += t;
    }
    const web = Math.round(totalGeral * 0.6 * 100) / 100, loja = totalGeral - web;
    const pagamentos = totalGeral ? linha("Vendas por Usuário (PDV/Web)")
      + linha("Eric Silva") + `<table><tr><th>Forma</th><th>Valor (R$)</th></tr><tr><td>Cartao Debito</td><td>${fmt(loja)}</td></tr><tr><td>Subtotal:</td><td>${fmt(loja)}</td></tr></table>`
      + linha("VENDAS WEB") + `<table><tr><th>Forma</th><th>Valor (R$)</th></tr><tr><td>PIX</td><td>${fmt(web)}</td></tr><tr><td>Subtotal:</td><td>${fmt(web)}</td></tr></table>`
      + `<table><tr><td>Total Geral:</td><td>R$ ${fmt(totalGeral)}</td></tr></table>`
      + linha("Consolidado por Forma de Pagamento")
      + `<table><tr><th>Forma de Pagamento</th><th>Parcelas</th><th>Valor Total (R$)</th></tr>
         <tr><td>Cartao Debito</td><td>1x</td><td>${fmt(loja)}</td></tr><tr><td>PIX</td><td>1x</td><td>${fmt(web)}</td></tr>
         <tr><td>Total Geral</td><td></td><td>${fmt(totalGeral)}</td></tr></table>` : "";
    return `<html><body style="font-family:Arial;font-size:12px">${topo(s)}<h1>Relatório</h1><h3>Período: ${ini} à ${fim}</h3>
      ${linha("Vendas por Evento sem Cortesias")}${out}
      <table><tr><td>Total Geral:</td><td>Qtd: ${qtdGeral} | R$ ${fmt(totalGeral)}</td></tr></table>${pagamentos}</body></html>`;
  }

  const selecao = (s) => `<html><head><style>.oculto{display:none}.card{border:1px solid #ccc;padding:12px;margin:6px;width:300px;display:inline-block}
      .switch{display:inline-block;position:relative;width:50px;height:24px}.switch input{opacity:0;width:0;height:0}.slider{position:absolute;inset:0;background:#ccc;border-radius:24px;cursor:pointer}</style></head><body>${topo(s)}
    <div class="panel-heading"><span>Selecionar Eventos</span><span class="badge" id="cont">0 selecionados</span>
      <label class="switch"><input type="checkbox" id="chkCortesia" checked><span class="slider"></span></label><strong id="lbl">Com Cortesia</strong></div>
    <button id="todos">Selecionar Todos</button> <button id="limpar">Limpar</button> <button id="gerar">Gerar Relatório</button>
    <div><input id="busca" placeholder="Buscar evento por nome..."></div>
    <div id="lista">${EVENTOS.map((n, i) => `
                    <div class="card evento-card">
                            <div class="panel-body">
                                <div class="evento-item">
                                    <input type="checkbox" class="ev" value="${i}">

                                    <span class="texto-evento">
                                        <strong>${n}        </strong><br>
                                        <small class="text-muted">
                                            15/11/2026
                                        </small>
                                    </span>
                                </div>
                            </div>
                    </div>`).join("")}</div>
    <ul class="pagination"><li><a href="#" data-p="1">1</a></li><li><a href="#" data-p="2">2</a></li></ul>
    <form id="f" method="post" action="/Reports/GerarRelatorioEventosDetalhados"><input type="hidden" name="eventos"><input type="hidden" name="comCortesia"></form>
    <script>
      let pag = 1, filtro = '';
      const cards = [...document.querySelectorAll('.card')];
      function desenhar() {
        const vis = cards.filter(c => c.textContent.toLowerCase().includes(filtro));
        cards.forEach(c => c.classList.add('oculto'));
        vis.slice((pag - 1) * ${POR_PAGINA}, pag * ${POR_PAGINA}).forEach(c => c.classList.remove('oculto'));
        document.getElementById('cont').textContent = document.querySelectorAll('.ev:checked').length + ' selecionados';
      }
      document.getElementById('busca').addEventListener('keyup', e => { filtro = e.target.value.toLowerCase(); pag = 1; desenhar(); });
      document.querySelectorAll('.pagination a').forEach(a => a.addEventListener('click', e => { e.preventDefault(); pag = Number(a.dataset.p); desenhar(); }));
      document.querySelectorAll('.ev').forEach(c => c.addEventListener('change', desenhar));
      cards.forEach(c => c.addEventListener('click', e => { if (e.target.tagName === 'INPUT') return; const k = c.querySelector('.ev'); k.checked = !k.checked; desenhar(); }));
      document.getElementById('todos').onclick = () => { document.querySelectorAll('.ev').forEach(c => c.checked = true); desenhar(); };
      document.getElementById('limpar').onclick = () => { document.querySelectorAll('.ev').forEach(c => c.checked = false); desenhar(); };
      document.getElementById('chkCortesia').addEventListener('change', e => { document.getElementById('lbl').textContent = e.target.checked ? 'Com Cortesia' : 'Sem Cortesia'; });
      document.getElementById('gerar').onclick = () => {
        const f = document.getElementById('f');
        f.eventos.value = [...document.querySelectorAll('.ev:checked')].map(c => c.value).join(',');
        f.comCortesia.value = document.getElementById('chkCortesia').checked ? '1' : '0';
        f.submit();
      };
      desenhar();
    </script></body></html>`;

  const srv = http.createServer(async (req, res) => {
    const url = req.url.split("?")[0];
    if (req.method === "POST" && url === "/login") {
      const b = new URLSearchParams(await corpo(req));
      if (b.get("usuario") === "eric" && b.get("senha") === "segredo" && b.get("ano") === "2026") {
        const id = `s${++st.logins}`; st.sessoes.set(id, { periodo: ["01/12/2026", "11/12/2026"] });
        return html(res, "", 302, { Location: "/Home/Index", "Set-Cookie": `sid=${id}; Path=/; HttpOnly` });
      }
      return html(res, "", 302, { Location: "/" });
    }
    const s = sessao(req);
    if (!s && url !== "/") return html(res, "", 302, { Location: "/" });
    if (url === "/") {
      return html(res, `<html><body><h3>LOG IN</h3><form method="post" action="/login"><input type="text" name="usuario"><input type="password" name="senha">
        <select name="ano"><option>2025</option><option selected>2026</option></select><button type="submit">ENTRAR</button></form></body></html>`);
    }
    if (url === "/Home/Index") return html(res, `<html><body>${topo(s)}<h1>RESUMO</h1></body></html>`);
    if (url === "/Home/Filtrar" && req.method === "POST") {
      const b = new URLSearchParams(await corpo(req));
      if (!b.get("De") || !b.get("Ate")) return html(res, "<h1>Server Error in '/' Application.</h1>", 500);
      s.periodo = [b.get("De"), b.get("Ate")];
      return html(res, "", 302, { Location: "/Reports/VendasEventosDetalhados/" });
    }
    if (url === "/Reports/VendasEventosDetalhados/") return html(res, selecao(s));
    if (url === "/Reports/GerarRelatorioEventosDetalhados" && req.method === "POST") {
      const b = new URLSearchParams(await corpo(req));
      const ids = (b.get("eventos") || "").split(",").filter(Boolean).map(Number);
      st.relatorios.push({ periodo: [...s.periodo], ids, cortesia: b.get("comCortesia") === "1" });
      return html(res, relatorio(s, ids));
    }
    html(res, "nao encontrado", 404);
  });
  return { srv, st, ouvir: () => new Promise((ok) => srv.listen(0, "127.0.0.1", () => ok(`http://127.0.0.1:${srv.address().port}`))) };
}
