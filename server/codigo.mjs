// Recuperar senha por código de 6 números (padrão EFCsys, skill recuperar-senha).
// O app não tem bot de WhatsApp: o código vai para o e-mail da conta por SMTP. No banco fica só o HMAC.
import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { q, tx } from "./db.mjs";
import { de, gerarHash, segredoApp } from "./auth.mjs";

const S = "point_analytics";
const VALIDADE_MIN = 10, MAX_ERROS = 5, POR_HORA_CONTA = 3, POR_HORA_ORIGEM = 10;
export const SENHA_MIN = 8;

const hmac = (usuarioId, codigo) => createHmac("sha256", segredoApp).update(`senha:${usuarioId}:${codigo}`).digest("hex");
const igual = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const normal = (login) => String(login ?? "").trim().toLowerCase().slice(0, 200);
const contaPorLogin = async (c, login) =>
  (await c.query(`SELECT id, login, email, ativo FROM ${S}.usuarios WHERE login = $1 OR lower(email) = $1 ORDER BY login = $1 DESC LIMIT 1`, [normal(login)])).rows[0];

let transporte;
async function smtp() {
  const { SMTP_HOST, SMTP_PORT, SMTP_USUARIO, SMTP_SENHA } = process.env;
  if (!SMTP_HOST || !SMTP_USUARIO || !SMTP_SENHA) return null;
  const porta = Number(SMTP_PORT) || 587;
  const { default: nodemailer } = await import("nodemailer"); // só carrega quando há e-mail para mandar (memória)
  // timeouts curtos: servidor de e-mail parado não pode travar o app
  return (transporte ||= nodemailer.createTransport({
    host: SMTP_HOST, port: porta, secure: porta === 465, auth: { user: SMTP_USUARIO, pass: SMTP_SENHA },
    connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 10_000,
  }));
}

function emailCodigo(codigo) {
  const html = `<!doctype html><html lang="pt-BR"><body style="margin:0;background:#07111F;padding:24px 12px;font-family:Barlow,system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;color:#E8F1FB">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
  <table role="presentation" width="100%" style="max-width:420px;background:#0D1A2C;border:1px solid #2A3E57;border-radius:12px" cellpadding="0" cellspacing="0">
  <tr><td style="padding:28px 24px 20px;text-align:center">
    <p style="margin:0;color:#20D7FF;font-weight:600;font-size:15px;letter-spacing:.02em">Point Analytics</p>
    <h1 style="font-size:20px;margin:14px 0 6px">Seu código para criar a senha nova</h1>
    <p style="margin:0 0 18px;color:#93A8C0;font-size:14px">Digite no app. Vale ${VALIDADE_MIN} minutos.</p>
    <p style="margin:0 auto 6px;display:inline-block;background:#13243B;border:1px solid #20D7FF;border-radius:10px;padding:14px 20px;font-size:32px;font-weight:600;letter-spacing:.3em;color:#E8F1FB;font-variant-numeric:tabular-nums">${codigo}</p>
  </td></tr>
  <tr><td style="border-top:2px dashed #2A3E57;padding:14px 24px 18px;text-align:center">
    <p style="margin:0;color:#93A8C0;font-size:13px">Não passe este código para ninguém. Se não foi você que pediu, ignore este e-mail.</p>
    <p style="margin:14px 0 0;font-size:12px"><a href="https://www.efcsys.com" style="color:#93A8C0;text-decoration:none">by: efcsys</a></p>
  </td></tr></table></td></tr></table></body></html>`;
  const text = `Point Analytics\n\nSeu código é ${codigo}\nVale ${VALIDADE_MIN} minutos. Não passe para ninguém.\nSe não foi você que pediu, ignore este e-mail.\n\nby: efcsys · https://www.efcsys.com`;
  return { subject: `Seu código do Point Analytics: ${codigo}`, html, text };
}

/** Pede o código. Responde sempre igual e na mesma hora: a conta é procurada e o código gerado depois da resposta,
 *  para nem o tempo de resposta entregar quais logins existem. */
export async function pedirCodigo(origem, login) {
  await q(`DELETE FROM ${S}.codigo_pedidos WHERE criado_em < now() - interval '1 hour'`);
  const chave = `origem:${origem}`;
  const porOrigem = Number((await q(`SELECT count(*) FROM ${S}.codigo_pedidos WHERE chave = $1`, [chave])).rows[0].count);
  if (porOrigem >= POR_HORA_ORIGEM || !normal(login)) return;
  await q(`INSERT INTO ${S}.codigo_pedidos (chave) VALUES ($1)`, [chave]);
  gerarEEnviar(login).catch((e) => console.error("Falha ao gerar o código de senha:", e.message));
}

async function gerarEEnviar(login) {
  const codigo = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const conta = await tx(async (c) => {
    await c.query(`DELETE FROM ${S}.codigos_senha WHERE criado_em < now() - interval '1 day'`);
    const u = await contaPorLogin(c, login);
    if (!u || !u.ativo || !u.email) return null; // sem conta, inativa ou sem e-mail: nada sai
    await c.query("SELECT pg_advisory_xact_lock(hashtext($1))", [u.id]); // dois pedidos juntos não deixam dois códigos valendo
    const naHora = Number((await c.query(`SELECT count(*) FROM ${S}.codigos_senha WHERE usuario_id = $1 AND criado_em > now() - interval '1 hour'`, [u.id])).rows[0].count);
    if (naHora >= POR_HORA_CONTA) return null;
    await c.query(`UPDATE ${S}.codigos_senha SET usado = true WHERE usuario_id = $1 AND NOT usado`, [u.id]);
    await c.query(`INSERT INTO ${S}.codigos_senha (usuario_id, codigo_hash, expira_em) VALUES ($1, $2, now() + make_interval(mins => $3))`,
      [u.id, hmac(u.id, codigo), VALIDADE_MIN]);
    return u;
  });
  if (!conta) return;
  const t = await smtp();
  if (!t) return console.warn("Código de senha gerado, mas o e-mail não está configurado (SMTP_*).");
  const remetente = process.env.EMAIL_REMETENTE || `Point Analytics <${process.env.SMTP_USUARIO}>`;
  await t.sendMail({ from: remetente, to: conta.email, ...emailCodigo(codigo) });
  console.log("E-mail do código de senha enviado.");
}

/** Senha trocada por outro caminho (Perfil, provisória do Master): o código pendente deixa de valer. */
export const invalidarCodigos = (c, usuarioId) => c.query(`UPDATE ${S}.codigos_senha SET usado = true WHERE usuario_id = $1 AND NOT usado`, [usuarioId]);

// Gasta uma tentativa antes de comparar (vale com vários pedidos ao mesmo tempo). Devolve { id, usuarioId } ou { erro }.
async function conferir(c, login, codigo) {
  if (!/^\d{6}$/.test(String(codigo ?? ""))) return { erro: "Digite os 6 números." };
  const u = await contaPorLogin(c, login);
  const r = u?.ativo ? (await c.query(
    `UPDATE ${S}.codigos_senha SET tentativas = tentativas + 1
      WHERE id = (SELECT max(id) FROM ${S}.codigos_senha WHERE usuario_id = $1) AND NOT usado AND expira_em > now() AND tentativas < $2
      RETURNING id, codigo_hash, tentativas`, [u.id, MAX_ERROS])).rows[0] : null;
  if (!r) return { erro: "Este código venceu ou foi bloqueado. Peça um novo." };
  if (!igual(r.codigo_hash, hmac(u.id, codigo)))
    return { erro: r.tentativas >= MAX_ERROS ? "Código errado 5 vezes. Peça um novo." : "Código incorreto. Confira e digite de novo." };
  await c.query(`UPDATE ${S}.codigos_senha SET tentativas = tentativas - 1 WHERE id = $1`, [r.id]); // acerto não conta como erro
  return { id: r.id, usuarioId: u.id, login: u.login, email: u.email };
}

/** Confere sem gastar o código (para a animação de acerto/erro). */
export async function verificarCodigo(login, codigo) {
  const r = await tx((c) => conferir(c, login, codigo));
  return r.erro ? { ok: false, erro: r.erro } : { ok: true };
}

/** Confere de novo, grava a senha nova, gasta o código e derruba sessões e etapas abertas. */
export async function confirmarCodigo(login, codigo, senha, origem) {
  senha = String(senha ?? "");
  if (senha.length < SENHA_MIN || senha.length > 200) return { ok: false, erro: `A senha precisa ter de ${SENHA_MIN} a 200 caracteres.` };
  return tx(async (c) => {
    const r = await conferir(c, login, codigo);
    if (r.erro) return { ok: false, erro: r.erro }; // a tentativa gasta fica gravada (a transação faz COMMIT)
    await c.query(`UPDATE ${S}.codigos_senha SET usado = true WHERE id = $1`, [r.id]);
    await c.query(`UPDATE ${S}.usuarios SET senha_hash = $2, senha_provisoria_ate = null WHERE id = $1`, [r.usuarioId, gerarHash(senha)]);
    await c.query(`DELETE FROM ${S}.sessoes WHERE usuario_id = $1`, [r.usuarioId]);
    await de.limparEtapas(c, r.usuarioId);
    // o código provou quem é: as travas de senha errada desta conta saem, para o login logo depois não ser barrado
    await c.query(`DELETE FROM ${S}.login_tentativas WHERE chave = ANY($1)`, [[`login:${r.login}`, `ip:${origem}`, ...(r.email ? [`login:${r.email.toLowerCase()}`] : [])]]);
    return { ok: true };
  });
}

/** Senha provisória de 6 números (Master cria ou redefine): vale 48 h e obriga a trocar no 1º acesso. */
export const novaProvisoria = () => String(randomInt(0, 1_000_000)).padStart(6, "0");
