// Login por usuário OU e-mail + senha. Sessão: token aleatório em cookie HttpOnly; no banco só o sha256 dele.
import { createHash, randomBytes } from "node:crypto";
import { q } from "./db.mjs";
import { confereHash, gerarHash } from "./senha.mjs";

export const COOKIE = "pa_sessao";
const DURACAO_DIAS = 30;
const sha = (t) => createHash("sha256").update(t).digest("hex");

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
           ON CONFLICT (login) DO UPDATE SET papel = 'master', ativo = true, senha_hash = excluded.senha_hash`,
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
           ON CONFLICT (chave) DO UPDATE SET
             tentativas = CASE WHEN point_analytics.login_tentativas.bloqueado_ate < now() THEN 1 ELSE point_analytics.login_tentativas.tentativas + 1 END,
             bloqueado_ate = CASE WHEN (CASE WHEN point_analytics.login_tentativas.bloqueado_ate < now() THEN 1 ELSE point_analytics.login_tentativas.tentativas + 1 END) >= $2
                                  THEN now() + interval '15 minutes' ELSE NULL END`, [chave, limite]);
}

export async function entrar(ip, login, senha) {
  const l = String(login || "").trim().toLowerCase().slice(0, 200);
  const chaves = [`ip:${ip}`, ...(l ? [`login:${l}`] : [])];
  if (await bloqueado(chaves)) return { erro: "Muitas tentativas. Tente de novo em alguns minutos." };

  const u = l ? (await q("SELECT id, senha_hash, ativo FROM point_analytics.usuarios WHERE login = $1 OR lower(email) = $1 LIMIT 1", [l])).rows[0] : null;
  // confere a senha mesmo sem usuário, para o tempo de resposta não entregar quais logins existem
  const ok = confereHash(senha, u?.senha_hash ?? "scrypt:00:00") && !!u;
  if (!ok) {
    await registrarErro(chaves[0], LIMITES.ip);
    if (chaves[1]) await registrarErro(chaves[1], LIMITES.login);
    return { erro: "Usuário ou senha não conferem. Confira e tente de novo." };
  }
  if (!u.ativo) return { erro: "Seu acesso está desativado. Fale com o Admin Master." };
  await q("DELETE FROM point_analytics.login_tentativas WHERE chave = ANY($1)", [chaves]);
  const token = randomBytes(32).toString("base64url");
  await q(`INSERT INTO point_analytics.sessoes (token_hash, usuario_id, expira_em) VALUES ($1, $2, now() + interval '${DURACAO_DIAS} days')`, [sha(token), u.id]);
  await q("DELETE FROM point_analytics.sessoes WHERE expira_em < now()");
  return { token, maxAge: DURACAO_DIAS * 86400 };
}

const tokenDoCookie = (req) => (req.headers.cookie || "").split(/;\s*/).find((c) => c.startsWith(COOKIE + "="))?.slice(COOKIE.length + 1);

/** Usuário da sessão (ativo e não expirada) ou null. */
export async function usuarioDaSessao(req) {
  const t = tokenDoCookie(req);
  if (!t) return null;
  const { rows } = await q(`SELECT u.id, u.nome, u.login, u.email, u.papel FROM point_analytics.sessoes s
                            JOIN point_analytics.usuarios u ON u.id = s.usuario_id
                            WHERE s.token_hash = $1 AND s.expira_em > now() AND u.ativo`, [sha(t)]);
  return rows[0] ?? null;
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

export function cookie(req, valor, maxAge) {
  const https = req.headers["x-forwarded-proto"] === "https" || process.env.NODE_ENV === "production";
  return `${COOKIE}=${valor}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${https ? "; Secure" : ""}`;
}

export { gerarHash };
