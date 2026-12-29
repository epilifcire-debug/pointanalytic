// Login por usuário OU e-mail + senha. Sessão: token aleatório em cookie HttpOnly; no banco só o sha256 dele.
import { createHash, randomBytes } from "node:crypto";
import { q, tx } from "./db.mjs";
import { confereHash, gerarHash } from "./senha.mjs";
import { criarDuasEtapas, lerModo, ErroDuasEtapas, ENTRE_DE_NOVO, ERRADO } from "./duasEtapas.mjs";

export const COOKIE = "pa_sessao";
export const COOKIE_ETAPA = "pa_etapa";
const DURACAO_DIAS = 30;
const sha = (t) => createHash("sha256").update(t).digest("hex");

// Duas etapas (Google Authenticator) para o Admin Master: ver docs/projetos/duas-etapas.md.
// Sem APP_SECRET, o segredo vem do endereço do banco (estável e fora do navegador). Trocar invalida os cadastros.
export const segredoApp = (process.env.APP_SECRET || "").length >= 16 ? process.env.APP_SECRET : sha(`point-analytics:${process.env.DATABASE_URL ?? ""}`);
export const de = criarDuasEtapas({ prefixo: "point_analytics.", segredoApp, emissor: "Point Analytics", modo: lerModo(process.env.DUAS_ETAPAS) });
export const ehAdmin = (papel) => papel === "master";
const db = { query: q }; // leituras fora de transação

async function criarSessao(c, usuarioId, duasEtapas) {
  const token = randomBytes(32).toString("base64url");
  await c.query(`INSERT INTO point_analytics.sessoes (token_hash, usuario_id, expira_em, duas_etapas) VALUES ($1, $2, now() + interval '${DURACAO_DIAS} days', $3)`, [sha(token), usuarioId, duasEtapas]);
  await c.query("DELETE FROM point_analytics.sessoes WHERE expira_em < now()");
  await c.query("DELETE FROM point_analytics.login_tentativas WHERE atualizado_em < now() - interval '1 day' AND (bloqueado_ate IS NULL OR bloqueado_ate < now())");
  return { token, maxAge: DURACAO_DIAS * 86400 };
}

/** Cria o primeiro Admin Master a partir das variáveis, se ainda não existir nenhum. */
export async function garantirMaster() {
  const { rowCount } = await q("SELECT 1 FROM point_analytics.usuarios WHERE papel = 'master' AND ativo");
  if (rowCount) return;
  const usuario = (process.env.ADMIN_USUARIO || "").trim().toLowerCase();
  const email = (process.env.ADMIN_EMAIL || "").trim().toLowerCase() || null;
  const hash = (process.env.ADMIN_SENHA_HASH || "").trim();
  if (!(usuario || email) || !hash.startsWith("scrypt:")) {
    console.error("Nenhum Admin Master no banco: defina ADMIN_USUARIO (ou ADMIN_EMAIL) e ADMIN_SENHA_HASH. Gere o hash com: node scripts/gerar-senha.mjs \"sua senha\"");
    return;
  }
  await q(`INSERT INTO point_analytics.usuarios (nome, login, email, senha_hash, papel)
           VALUES ($1, $2, $3, $4, 'master')
           ON CONFLICT (login) DO UPDATE SET papel = 'master', ativo = true, senha_hash = excluded.senha_hash, senha_provisoria_ate = null`,
    [process.env.ADMIN_NOME || "Eric Filipe", usuario || email, email, hash]);
  console.log(`Admin Master criado: ${usuario || email}`);
}

// Limite de tentativas: 5 erros por IP ou 10 por login bloqueiam por 15 minutos.
// (O limite por login vale mesmo se alguém trocar de IP a cada tentativa.)
const LIMITES = { ip: 5, login: 10 };
async function bloqueado(chaves) {
  const { rows } = await q("SELECT 1 FROM point_analytics.login_tentativas WHERE chave = ANY($1) AND bloqueado_ate > now() LIMIT 1", [chaves]);
  return rows.length > 0;
}
async function registrarErro(chave, limite) {
  await q(`INSERT INTO point_analytics.login_tentativas (chave, tentativas) VALUES ($1, 1)
           ON CONFLICT (chave) DO UPDATE SET atualizado_em = now(),
             tentativas = CASE WHEN point_analytics.login_tentativas.bloqueado_ate < now() THEN 1 ELSE point_analytics.login_tentativas.tentativas + 1 END,
             bloqueado_ate = CASE WHEN (CASE WHEN point_analytics.login_tentativas.bloqueado_ate < now() THEN 1 ELSE point_analytics.login_tentativas.tentativas + 1 END) >= $2
                                  THEN now() + interval '15 minutes' ELSE NULL END`, [chave, limite]);
}

export async function entrar(ip, login, senha, aceitaEtapas) {
  const l = String(login || "").trim().toLowerCase().slice(0, 200);
  const chaves = [`ip:${ip}`, ...(l ? [`login:${l}`] : [])];
  if (await bloqueado(chaves)) return { erro: "Muitas tentativas. Tente de novo em alguns minutos." };

  const u = l ? (await q("SELECT id, senha_hash, ativo, papel, senha_provisoria_ate < now() AS provisoria_vencida FROM point_analytics.usuarios WHERE login = $1 OR lower(email) = $1 ORDER BY login = $1 DESC LIMIT 1", [l])).rows[0] : null;
  // confere a senha mesmo sem usuário, para o tempo de resposta não entregar quais logins existem
  const ok = confereHash(senha, u?.senha_hash ?? "scrypt:00:00") && !!u;
  if (!ok) {
    await registrarErro(chaves[0], LIMITES.ip);
    if (chaves[1]) await registrarErro(chaves[1], LIMITES.login);
    return { erro: "Usuário ou senha não conferem. Confira e tente de novo." };
  }
  if (!u.ativo) return { erro: "Seu acesso está desativado. Fale com o Admin Master." };
  if (u.provisoria_vencida) return { erro: "Esta senha provisória venceu (vale 48 horas). Peça outra ao Admin Master." };
  await q("DELETE FROM point_analytics.login_tentativas WHERE chave = ANY($1)", [chaves]);
  const cadastrado = await de.cadastrado(db, u.id);
  if (de.cobrado(ehAdmin(u.papel), cadastrado)) {
    // senha certa de admin: ainda sem sessão, falta o código do autenticador (ou cadastrar o celular)
    if (!aceitaEtapas) return { erro: "Feche e abra o app de novo para atualizar antes de entrar." }; // PWA antigo não tem a tela do código
    const etapa = cadastrado ? "codigo" : "cadastrar";
    return { etapa, tokenEtapa: await tx((c) => de.novaEtapa(c, u.id, etapa)) };
  }
  return tx((c) => criarSessao(c, u.id, false));
}

const lerCookies = (req) => Object.fromEntries((req.headers.cookie || "").split(/;\s*/).filter(Boolean).map((c) => [c.slice(0, c.indexOf("=")), c.slice(c.indexOf("=") + 1)]));
const etapaDoCookie = (req) => lerCookies(req)[COOKIE_ETAPA];

/** Qual etapa este navegador tem aberta (a página recarregou no meio, ex.: ida ao autenticador). */
export async function etapaAberta(req) {
  const t = etapaDoCookie(req);
  return tx(async (c) => ((await de.lerEtapa(c, t, "codigo")) ? "codigo" : (await de.lerEtapa(c, t, "cadastrar")) ? "cadastrar" : null));
}

/** Código do autenticador (ou de reserva) depois da senha certa: cria a sessão. */
export async function confirmarEtapa(req, codigo) {
  const r = await tx(async (c) => {
    const e = await de.lerEtapa(c, etapaDoCookie(req), "codigo");
    if (!e) throw new ErroDuasEtapas(400, ENTRE_DE_NOVO);
    if (!(await de.segundaEtapa(c, e.user_id, codigo))) { await de.errouEtapa(c, e); return null; }
    await de.fecharEtapa(c, e);
    return criarSessao(c, e.user_id, true);
  });
  if (!r) throw new ErroDuasEtapas(400, ERRADO);
  return r;
}

/** Quem está cadastrando: a etapa "cadastrar" aberta depois da senha, ou o admin logado (pelo Perfil, com a senha). */
async function quemCadastra(c, req) {
  const e = await de.lerEtapa(c, etapaDoCookie(req), "cadastrar");
  if (e) return { id: e.user_id, de: e.token_hash, etapa: e };
  const u = await usuarioDaSessao(req);
  if (!u) throw new ErroDuasEtapas(401, "Sua sessão expirou. Entre de novo.");
  if (!ehAdmin(u.papel)) throw new ErroDuasEtapas(403, "Só o Admin Master usa as duas etapas.");
  return { id: u.id, de: null, login: u.login };
}

export async function iniciarCadastro(req, ip, { senha, codigo }) {
  const r = await tx(async (c) => {
    const quem = await quemCadastra(c, req);
    if (!quem.de) {
      // pelo Perfil: confirma a senha, com o mesmo limite de tentativas do login
      const chaves = [`ip:${ip}`, `login:${quem.login}`];
      if (await bloqueado(chaves)) throw new ErroDuasEtapas(429, "Muitas tentativas. Tente de novo em alguns minutos.");
      const hash = (await c.query("SELECT senha_hash FROM point_analytics.usuarios WHERE id = $1", [quem.id])).rows[0]?.senha_hash;
      if (!confereHash(senha, hash ?? "scrypt:00:00")) { await registrarErro(chaves[0], LIMITES.ip); await registrarErro(chaves[1], LIMITES.login); return { senhaErrada: true }; }
    }
    const conta = (await c.query("SELECT login FROM point_analytics.usuarios WHERE id = $1", [quem.id])).rows[0]?.login ?? "admin";
    return { qr: await de.iniciar(c, quem.id, conta, { de: quem.de, codigoAtual: codigo }) };
  });
  if (r.senhaErrada) throw new ErroDuasEtapas(400, "Senha incorreta.");
  if (!r.qr) throw new ErroDuasEtapas(400, ERRADO);
  return r.qr;
}

/** Primeiro código certo: ativa, derruba as outras sessões da pessoa e entra com uma sessão nova. Devolve os códigos de reserva. */
export async function ativarCadastro(req, codigo) {
  const r = await tx(async (c) => {
    const quem = await quemCadastra(c, req);
    const reserva = await de.ativar(c, quem.id, quem.de, codigo);
    if (!reserva) { if (quem.etapa) await de.errouEtapa(c, quem.etapa); return null; }
    await c.query("DELETE FROM point_analytics.sessoes WHERE usuario_id = $1", [quem.id]);
    return { reserva, sessao: await criarSessao(c, quem.id, true) };
  });
  if (!r) throw new ErroDuasEtapas(400, ERRADO);
  return r;
}

const tokenDoCookie = (req) => (req.headers.cookie || "").split(/;\s*/).find((c) => c.startsWith(COOKIE + "="))?.slice(COOKIE.length + 1);

/** Usuário da sessão (ativo e não expirada) ou null. */
export async function usuarioDaSessao(req) {
  const t = tokenDoCookie(req);
  if (!t) return null;
  const { rows } = await q(`SELECT u.id, u.nome, u.login, u.email, u.papel, s.duas_etapas, u.senha_provisoria_ate IS NOT NULL AS trocar_senha,
                              EXISTS (SELECT 1 FROM point_analytics.duas_etapas d WHERE d.user_id = u.id::text AND d.ativo_em IS NOT NULL) AS cadastrado
                            FROM point_analytics.sessoes s
                            JOIN point_analytics.usuarios u ON u.id = s.usuario_id
                            WHERE s.token_hash = $1 AND s.expira_em > now() AND u.ativo
                              AND (u.senha_provisoria_ate IS NULL OR u.senha_provisoria_ate > now())`, [sha(t)]);
  const u = rows[0];
  // toda rota passa por aqui: admin cobrado sem a segunda etapa não tem sessão
  if (!u || (de.cobrado(ehAdmin(u.papel), u.cadastrado) && !u.duas_etapas)) return null;
  const { duas_etapas, cadastrado, ...me } = u;
  return { ...me, duas_etapas_ativo: cadastrado };
}

/** Troca a própria senha: as outras sessões dessa pessoa (outros aparelhos) saem; a atual continua. */
export async function encerrarOutrasSessoes(req, usuarioId) {
  const t = tokenDoCookie(req);
  await q("DELETE FROM point_analytics.sessoes WHERE usuario_id = $1 AND token_hash <> $2", [usuarioId, t ? sha(t) : ""]);
}

export async function sair(req) {
  const t = tokenDoCookie(req);
  if (t) await q("DELETE FROM point_analytics.sessoes WHERE token_hash = $1", [sha(t)]);
}

export function cookie(req, valor, maxAge, nome = COOKIE) {
  const https = req.headers["x-forwarded-proto"] === "https" || process.env.NODE_ENV === "production";
  return `${nome}=${valor}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${https ? "; Secure" : ""}`;
}

export { gerarHash };
