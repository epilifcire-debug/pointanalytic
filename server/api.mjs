// API do Point Analytics. Toda rota exige sessão; o papel decide o que cada um pode fazer.
import { q, tx } from "./db.mjs";
import { ativarCadastro, confirmarEtapa, cookie, COOKIE_ETAPA, de, encerrarOutrasSessoes, entrar, etapaAberta, gerarHash, iniciarCadastro, sair, usuarioDaSessao } from "./auth.mjs";
import { ErroDuasEtapas } from "./duasEtapas.mjs";
import { confirmarCodigo, invalidarCodigos, novaProvisoria, pedirCodigo, verificarCodigo } from "./codigo.mjs";

const PAPEIS = ["master", "financeiro", "rh", "leitura"];
const OPS = ["PRECAJU", "SHOWS"];
const FIN = ["master", "financeiro"];
const CADASTRO = ["master", "rh"];
const S = "point_analytics";

// resposta com status/cabeçalhos próprios (o resto devolve só o corpo, com 200)
class Resp { constructor(status, corpo, extra = {}) { Object.assign(this, { status, corpo, extra }); } }
class Erro extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const exigir = (u, papeis) => { if (!papeis.includes(u.papel)) throw new Erro(403, "Seu perfil não tem acesso a esta ação."); };
const data = (v, campo = "data") => { if (!/^\d{4}-\d{2}-\d{2}$/.test(String(v ?? ""))) throw new Erro(400, `Informe ${campo} no formato AAAA-MM-DD.`); return v; };
const op = (v) => { if (!OPS.includes(v)) throw new Erro(400, "Operação inválida."); return v; };
const uuid = (v) => { if (!/^[0-9a-f-]{36}$/i.test(String(v ?? ""))) throw new Erro(400, "Identificador inválido."); return v; };
const email = (v) => {
  const e = String(v ?? "").trim().toLowerCase();
  if (!e) return null;
  if (e.length > 200 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw new Erro(400, "E-mail inválido.");
  return e;
};
const texto = (v, min, msg) => { const t = String(v ?? "").trim(); if (t.length < min) throw new Erro(400, msg); return t.slice(0, 200); };

function lerCorpo(req, limite) {
  return new Promise((resolve, reject) => {
    const partes = []; let tam = 0;
    req.on("data", (b) => {
      tam += b.length;
      if (tam > limite) { reject(new Erro(413, "Arquivo grande demais (máx. 20 MB).")); req.destroy(); return; }
      partes.push(b);
    });
    req.on("end", () => resolve(Buffer.concat(partes)));
    req.on("error", reject);
  });
}
async function json(req, limite = 1_000_000) {
  const b = await lerCorpo(req, limite);
  try { return JSON.parse(b.toString() || "{}"); } catch { throw new Erro(400, "Dados inválidos."); }
}
// IP de quem pediu: o último item do X-Forwarded-For é o que o proxy da Shard acrescentou
// (os primeiros podem ser inventados por quem faz o pedido).
// Chave de origem para o limite de tentativas: a cadeia inteira do X-Forwarded-For (não só o 1º item, que o
// cliente pode inventar). Quem trocar o cabeçalho só escapa da trava por origem; a trava por login continua valendo.
const ip = (req) => (String(req.headers["x-forwarded-for"] || "").replace(/\s+/g, "") || String(req.socket.remoteAddress || "?")).slice(0, 200);

// ---------- rotas ----------
const rotas = {
  // sessão
  "POST /api/entrar": async (req) => {
    const { login, senha, etapas } = await json(req);
    const r = await entrar(ip(req), login, senha, etapas === true);
    if (r.erro) throw new Erro(401, r.erro);
    if (r.etapa) return new Resp(200, { etapa: r.etapa }, { "Set-Cookie": cookie(req, r.tokenEtapa, 600, COOKIE_ETAPA) });
    return new Resp(200, { ok: true }, { "Set-Cookie": cookie(req, r.token, r.maxAge) });
  },
  // duas etapas (Google Authenticator) do Admin Master
  "GET /api/etapa": async (req) => ({ etapa: await etapaAberta(req) }),
  "POST /api/etapa/confirmar": async (req) => {
    const { codigo } = await json(req);
    const r = await confirmarEtapa(req, codigo);
    return new Resp(200, { ok: true }, { "Set-Cookie": [cookie(req, r.token, r.maxAge), cookie(req, "", 0, COOKIE_ETAPA)] });
  },
  "POST /api/duas-etapas/iniciar": async (req) => iniciarCadastro(req, ip(req), await json(req)),
  "POST /api/duas-etapas/ativar": async (req) => {
    const { codigo } = await json(req);
    const r = await ativarCadastro(req, codigo);
    return new Resp(200, { reserva: r.reserva }, { "Set-Cookie": [cookie(req, r.sessao.token, r.sessao.maxAge), cookie(req, "", 0, COOKIE_ETAPA)] });
  },
  "GET /api/duas-etapas": async (_req, u) => {
    exigir(u, ["master"]);
    const r = await de.resumo({ query: q }, u.id);
    return { ...r, cadastrados: await de.cadastrados({ query: q }) }; // o Master vê quem já cadastrou, para saber quando ligar a exigência
  },
  "POST /api/sair": async (req) => { await sair(req); return new Resp(200, { ok: true }, { "Set-Cookie": cookie(req, "", 0) }); },
  "GET /api/me": async (_req, u) => u,
  // recuperar senha por código no e-mail (sem sessão; resposta do pedido é sempre a mesma)
  "POST /api/senha/pedir": async (req) => { const { login } = await json(req); await pedirCodigo(ip(req), login); return { ok: true }; },
  "POST /api/senha/verificar": async (req) => {
    const { login, codigo } = await json(req);
    const r = await verificarCodigo(login, codigo);
    return r.ok ? r : new Resp(400, r);
  },
  "POST /api/senha/confirmar": async (req) => {
    const { login, codigo, senha } = await json(req);
    const r = await confirmarCodigo(login, codigo, senha, ip(req));
    return r.ok ? r : new Resp(400, r);
  },
  "POST /api/minha-senha": async (req, u) => {
    const { senha } = await json(req);
    if (String(senha ?? "").length < 8) throw new Erro(400, "A senha precisa ter pelo menos 8 caracteres.");
    await q(`UPDATE ${S}.usuarios SET senha_hash = $1, senha_provisoria_ate = null WHERE id = $2`, [gerarHash(senha), u.id]);
    await encerrarOutrasSessoes(req, u.id);
    await invalidarCodigos({ query: q }, u.id);
    await de.limparEtapas({ query: q }, u.id); // etapas abertas com a senha antiga deixam de valer
    return { ok: true };
  },

  // vendas (todos)
  "GET /api/vendas": async (req, _u, p) => {
    const ini = data(p.get("ini"), "o início"), fim = data(p.get("fim"), "o fim");
    // shortcut: devolve todas as linhas do período; se passar de ~50 mil, agregar no banco
    return (await q(`SELECT data, operacao, evento, setor, categoria, lote, tipo, valor_unitario, quantidade, total
                     FROM ${S}.v_vendas WHERE data BETWEEN $1 AND $2 ORDER BY data`, [ini, fim])).rows;
  },
  "GET /api/grupos": async () => (await q(`SELECT code, name, ordem FROM ${S}.seller_groups ORDER BY ordem`)).rows,
  "GET /api/vendedores": async () => (await q(`
    SELECT s.id, s.name, s.group_code, s.fixo, s.active,
           coalesce(json_agg(json_build_object('id', a.id, 'alias', a.alias) ORDER BY a.alias) FILTER (WHERE a.id IS NOT NULL), '[]') AS aliases
    FROM ${S}.sellers s LEFT JOIN ${S}.seller_aliases a ON a.seller_id = s.id
    GROUP BY s.id ORDER BY s.name`)).rows,
  "GET /api/importacoes": async (_req, _u, p) => {
    const ini = data(p.get("ini"), "o início"), fim = data(p.get("fim"), "o fim");
    return (await q(`SELECT ri.id, ri.file_name, ri.operacao, coalesce(e.display_name, ri.evento) AS evento, ri.period_start, ri.period_end,
                            ri.imported_at, ri.status, ri.total_quantity, ri.total_amount, ri.event_total, ri.financial_total,
                            ri.validation_status, ri.validation_difference, ri.consolidado, ri.parse_warnings,
                            EXISTS (SELECT 1 FROM ${S}.report_files f WHERE f.report_import_id = ri.id) AS tem_pdf
                     FROM ${S}.report_imports ri LEFT JOIN ${S}.events e ON e.normalized_name = ri.evento
                     WHERE ri.period_start <= $2 AND ri.period_end >= $1
                     ORDER BY ri.period_start DESC, ri.evento NULLS FIRST, ri.imported_at DESC`, [ini, fim])).rows;
  },

  // financeiro
  "GET /api/pagamentos": async (_req, u, p) => {
    exigir(u, FIN);
    return (await q(`SELECT data, operacao, seller_id, vendedor, seller_name_raw, group_code, forma, forma_raw, valor
                     FROM ${S}.v_pagamentos WHERE data = $1 AND operacao = $2`, [data(p.get("data")), op(p.get("op"))])).rows;
  },
  // vendedor × evento (relatórios por evento)
  "GET /api/pagamentos-eventos": async (_req, u, p) => {
    exigir(u, FIN);
    return (await q(`SELECT data, operacao, evento, seller_id, vendedor, seller_name_raw, group_code, forma, valor
                     FROM ${S}.v_pagamentos_evento WHERE data = $1 AND operacao = $2`, [data(p.get("data")), op(p.get("op"))])).rows;
  },
  "GET /api/fechamento": async (_req, u, p) => {
    exigir(u, FIN);
    const closing = (await q(`SELECT id, date, operacao, status, event_total, financial_total, difference, closed_at
                              FROM ${S}.daily_closings WHERE date = $1 AND operacao = $2`, [data(p.get("data")), op(p.get("op"))])).rows[0] ?? null;
    const checks = closing ? (await q(`SELECT seller_id, checked, checked_at, checked_by_nome FROM ${S}.seller_checks WHERE closing_id = $1`, [closing.id])).rows : [];
    return { closing, checks };
  },
  "POST /api/conferir": async (req, u) => {
    exigir(u, FIN);
    const b = await json(req);
    await q(`SELECT ${S}.marcar_conferido($1, $2, $3, $4, $5)`, [data(b.data), op(b.operacao), uuid(b.seller_id), !!b.checked, u.id]);
    return { ok: true };
  },
  "POST /api/fechar": async (req, u) => {
    exigir(u, FIN);
    const b = await json(req);
    await q(`SELECT ${S}.fechar_dia($1, $2, $3)`, [data(b.data), op(b.operacao), u.id]);
    return { ok: true };
  },
  "POST /api/reabrir": async (req, u) => {
    exigir(u, ["master"]);
    const b = await json(req);
    await q(`UPDATE ${S}.daily_closings SET status = 'aberto', closed_by = NULL, closed_at = NULL WHERE date = $1 AND operacao = $2`, [data(b.data), op(b.operacao)]);
    return { ok: true };
  },
  // PDF vai em base64 dentro do JSON (até 20 MB de PDF)
  "POST /api/importar": async (req, u) => {
    exigir(u, FIN);
    const b = await json(req, 30_000_000);
    const pdf = Buffer.from(String(b.pdf_base64 ?? ""), "base64");
    if (pdf.subarray(0, 5).toString() !== "%PDF-") throw new Erro(400, "O arquivo enviado não é um PDF.");
    if (pdf.length > 20 * 1024 * 1024) throw new Erro(413, "O PDF passa de 20 MB.");
    const d = b.dados ?? {};
    op(d.operacao);
    d.evento = d.evento == null ? null : texto(d.evento, 2, "Nome do evento inválido."); // null = relatório geral do dia
    // app antigo em cache lia o PDF pela metade: sem os totais, não grava
    if (d.vendas?.length && (d.financial_total == null || d.total_amount == null))
      throw new Erro(400, "A leitura do PDF ficou incompleta (faltou o total dos vendedores ou das formas de pagamento). Atualize o app (recarregue a página) e importe de novo.");
    const { createHash } = await import("node:crypto");
    d.file_sha256 = createHash("sha256").update(pdf).digest("hex"); // o hash vale pelo arquivo recebido, não pelo informado
    d.file_size = pdf.length;
    const id = (await q(`SELECT ${S}.importar_relatorio($1, $2, $3) AS id`, [d, pdf, u.id])).rows[0].id;
    return new Resp(201, { id });
  },
  "DELETE /api/importacoes/:id": async (_req, u, _p, id) => {
    exigir(u, ["master"]);
    await q(`DELETE FROM ${S}.report_imports WHERE id = $1`, [uuid(id)]);
    return { ok: true };
  },
  "GET /api/importacoes/:id/pdf": async (_req, u, _p, id, res) => {
    exigir(u, FIN);
    const r = (await q(`SELECT ri.file_name, f.pdf FROM ${S}.report_imports ri JOIN ${S}.report_files f ON f.report_import_id = ri.id WHERE ri.id = $1`, [uuid(id)])).rows[0];
    if (!r) throw new Erro(404, "PDF não encontrado.");
    const nome = r.file_name.replace(/[^\w.\- ]+/g, "_");
    res.writeHead(200, { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${nome}"`, "Cache-Control": "private, no-store" });
    res.end(r.pdf);
    return null;
  },

  // vendedores (Master e RH)
  "GET /api/pendentes": async (_req, u) => {
    exigir(u, ["master", "rh", "financeiro"]);
    return (await q(`SELECT min(sp.seller_name_raw) AS nome, count(*)::int AS ocorrencias, sum(sp.amount) AS valor, max(ri.period_start) AS ultima_data
                     FROM ${S}.seller_payments sp JOIN ${S}.report_imports ri ON ri.id = sp.report_import_id
                     WHERE sp.seller_id IS NULL AND ri.evento IS NULL GROUP BY sp.seller_name_norm ORDER BY max(ri.period_start) DESC`)).rows;
  },
  "POST /api/classificar": async (req, u) => {
    exigir(u, CADASTRO);
    const b = await json(req);
    await q(`SELECT ${S}.classificar_nome($1, $2)`, [texto(b.nome, 1, "Nome vazio."), uuid(b.seller_id)]);
    return { ok: true };
  },
  "POST /api/vendedores": async (req, u) => {
    exigir(u, CADASTRO);
    const b = await json(req);
    const nome = texto(b.name, 2, "Informe o nome como deve aparecer no fechamento.");
    if (b.group_code === "VENDAS_WEB") throw new Erro(400, "Vendas Web é um canal fixo do sistema.");
    if (b.id) {
      const r = await q(`UPDATE ${S}.sellers SET name = $2, group_code = $3, active = $4 WHERE id = $1 AND NOT fixo RETURNING id`, [uuid(b.id), nome, b.group_code, !!b.active]);
      if (!r.rowCount) throw new Erro(404, "Vendedor não encontrado ou é canal fixo.");
      return { id: b.id };
    }
    return (await q(`INSERT INTO ${S}.sellers (name, group_code, active) VALUES ($1, $2, $3) RETURNING id`, [nome, b.group_code, b.active !== false])).rows[0];
  },
  "POST /api/aliases": async (req, u) => {
    exigir(u, CADASTRO);
    const b = await json(req);
    return (await q(`INSERT INTO ${S}.seller_aliases (seller_id, alias) VALUES ($1, $2) RETURNING id`, [uuid(b.seller_id), texto(b.alias, 2, "Informe o apelido.")])).rows[0];
  },
  "DELETE /api/aliases/:id": async (_req, u, _p, id) => {
    exigir(u, CADASTRO);
    await q(`DELETE FROM ${S}.seller_aliases WHERE id = $1`, [uuid(id)]);
    return { ok: true };
  },

  // usuários (só Master)
  "GET /api/usuarios": async (_req, u) => {
    exigir(u, ["master"]);
    return (await q(`SELECT id, nome, login, email, papel, ativo FROM ${S}.usuarios ORDER BY nome`)).rows;
  },
  "POST /api/usuarios": async (req, u) => {
    exigir(u, ["master"]);
    const b = await json(req);
    const nome = texto(b.nome, 2, "Informe o nome.");
    const login = texto(b.login, 2, "Informe o usuário ou e-mail de login.").toLowerCase().replace(/\s+/g, ".");
    if (!/^[a-z0-9._%+\-@]+$/.test(login)) throw new Erro(400, "Login inválido. Use letras, números, ponto ou hífen, ou um e-mail.");
    if (!PAPEIS.includes(b.papel)) throw new Erro(400, "Perfil inválido.");
    const provisoria = novaProvisoria();
    await q(`INSERT INTO ${S}.usuarios (nome, login, email, senha_hash, papel, senha_provisoria_ate) VALUES ($1, $2, $3, $4, $5, now() + interval '48 hours')`,
      [nome, login, email(b.email) ?? (login.includes("@") ? login : null), gerarHash(provisoria), b.papel]);
    return new Resp(201, { provisoria });
  },
  "PATCH /api/usuarios/:id": async (req, u, _p, id) => {
    exigir(u, ["master"]);
    const b = await json(req);
    if (!PAPEIS.includes(b.papel)) throw new Erro(400, "Perfil inválido.");
    if (id === u.id && (b.papel !== "master" || !b.ativo)) throw new Erro(400, "Você não pode tirar o próprio acesso de Admin Master.");
    await tx(async (c) => {
      const r = await c.query(`UPDATE ${S}.usuarios SET nome = $2, papel = $3, ativo = $4, email = CASE WHEN $6 THEN $5 ELSE email END WHERE id = $1`,
        [uuid(id), texto(b.nome, 2, "Informe o nome."), b.papel, !!b.ativo, email(b.email), b.email !== undefined]); // app antigo não manda o e-mail: mantém
      if (!r.rowCount) throw new Erro(404, "Usuário não encontrado.");
      if (!b.ativo) await c.query(`DELETE FROM ${S}.sessoes WHERE usuario_id = $1`, [id]); // desativado sai na hora
      if (!b.ativo) await de.limparEtapas(c, id);
    });
    return { ok: true };
  },
  "POST /api/usuarios/:id/senha": async (_req, u, _p, id) => {
    exigir(u, ["master"]);
    const provisoria = novaProvisoria();
    await tx(async (c) => {
      const r = await c.query(`UPDATE ${S}.usuarios SET senha_hash = $2, senha_provisoria_ate = now() + interval '48 hours' WHERE id = $1`, [uuid(id), gerarHash(provisoria)]);
      if (!r.rowCount) throw new Erro(404, "Usuário não encontrado.");
      await c.query(`DELETE FROM ${S}.sessoes WHERE usuario_id = $1`, [id]);
      await de.limparEtapas(c, id);
      await invalidarCodigos(c, id);
    });
    return { provisoria }; // mostrada uma vez para o Master; não fica em lugar nenhum
  },
  // Master apaga o cadastro do autenticador de outro Master (perdeu o celular e os códigos de reserva)
  "POST /api/usuarios/:id/zerar-duas-etapas": async (_req, u, _p, id) => {
    exigir(u, ["master"]);
    if (id === u.id) throw new Erro(400, "Para trocar o seu celular, use Perfil > Duas etapas.");
    const alvo = (await q(`SELECT papel FROM ${S}.usuarios WHERE id = $1`, [uuid(id)])).rows[0];
    if (!alvo) throw new Erro(404, "Usuário não encontrado.");
    await tx(async (c) => {
      await de.zerar(c, id);
      await c.query(`DELETE FROM ${S}.sessoes WHERE usuario_id = $1`, [id]);
    });
    console.log(new Date().toISOString(), "duas_etapas_zeradas", { por: u.id, de: id });
    return { ok: true };
  },
};

// sem sessão: login e as etapas que vêm logo depois da senha (iniciar/ativar também servem ao Perfil e conferem a sessão por dentro)
const PUBLICAS = new Set(["POST /api/senha/pedir", "POST /api/senha/verificar", "POST /api/senha/confirmar", "POST /api/entrar", "POST /api/sair", "GET /api/etapa", "POST /api/etapa/confirmar", "POST /api/duas-etapas/iniciar", "POST /api/duas-etapas/ativar"]);
const SO_COM_PROVISORIA = new Set(["GET /api/me", "POST /api/minha-senha", "POST /api/sair"]);
// casa "METODO /caminho" com rotas fixas ou com :id
const tabela = Object.entries(rotas).map(([k, fn]) => {
  const [metodo, caminho] = k.split(" ");
  return { metodo, re: new RegExp(`^${caminho.replace(":id", "([^/]+)")}$`), fn, publica: PUBLICAS.has(k) };
});

const MENSAGENS_UNICAS = {
  sellers_normalized_name_key: "Já existe um vendedor com este nome.",
  seller_aliases_normalized_alias_key: "Esse apelido já está ligado a um vendedor.",
  usuarios_login_key: "Já existe um usuário com este login.",
  usuarios_email_key: "Já existe um usuário com este e-mail.",
  report_imports_file_sha256_key: "Este PDF já foi importado.",
};

export async function api(req, res, url, cabecalhos) {
  const enviar = (status, corpo, extra = {}) => {
    res.writeHead(status, { ...cabecalhos, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...extra });
    res.end(JSON.stringify(corpo));
  };
  try {
    const rota = tabela.find((r) => r.metodo === req.method && r.re.test(url.pathname));
    if (!rota) throw new Erro(404, "Rota não encontrada.");
    // pedidos que mudam dados só aceitam a própria origem (proteção contra CSRF além do SameSite)
    if (req.method !== "GET" && req.headers.origin && new URL(req.headers.origin).host !== req.headers.host)
      throw new Erro(403, "Origem não permitida.");
    const u = rota.publica ? null : await usuarioDaSessao(req);
    if (!rota.publica && !u) throw new Erro(401, "Sua sessão expirou. Entre de novo.");
    // entrou com senha provisória: só cria a senha nova (ou sai) antes de usar o resto
    if (u?.trocar_senha && !SO_COM_PROVISORIA.has(`${req.method} ${url.pathname}`)) throw new Erro(403, "Crie a sua senha nova antes de continuar.");
    const id = url.pathname.match(rota.re)?.[1];
    const r = await rota.fn(req, u, url.searchParams, id, res);
    if (r === null) return; // a rota já respondeu (PDF)
    r instanceof Resp ? enviar(r.status, r.corpo, r.extra) : enviar(200, r);
  } catch (e) {
    if (e instanceof Erro || e instanceof ErroDuasEtapas) return enviar(e.status, { erro: e.message });
    if (e?.code === "P0001") return enviar(400, { erro: e.message });
    if (e?.code === "23505") return enviar(409, { erro: MENSAGENS_UNICAS[e.constraint] ?? "Registro duplicado." });
    if (e?.code === "23502" || e?.code === "23503" || e?.code === "23514" || e?.code === "22P02" || e?.code === "22007" || e?.code === "22008") return enviar(400, { erro: "Dados inválidos para esta operação." });
    console.error(new Date().toISOString(), req.method, url.pathname, e);
    enviar(500, { erro: "Erro no servidor. Tente de novo; se continuar, avise o suporte." });
  }
}
