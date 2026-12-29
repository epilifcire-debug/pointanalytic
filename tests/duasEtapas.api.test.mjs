// Duas etapas pela API, num Postgres local. Rode: TESTE_DB=postgres://... node --test tests/duasEtapas.api.test.mjs (com o dist/ já gerado)
import test from "node:test";
import assert from "node:assert/strict";
import pg from "pg";
import { gerarHash } from "../server/senha.mjs";
import { aparelho, subir, totp } from "./harness.mjs";

const url = process.env.TESTE_DB;
const PORTA = 3917, BASE = `http://127.0.0.1:${PORTA}`;
const env = (modo) => ({ DATABASE_URL: url, DATABASE_SSL: "false", ADMIN_USUARIO: "eric", ADMIN_SENHA_HASH: gerarHash("senhaforte1"), DUAS_ETAPAS: modo, NODE_ENV: "test" });
const srv = (modo) => subir("node", ["server.mjs"], { cwd: new URL("..", import.meta.url).pathname, env: env(modo), porta: PORTA });

test("duas etapas do Admin Master", { skip: !url }, async () => {
  const banco = new pg.Pool({ connectionString: url });
  await banco.query("DROP SCHEMA IF EXISTS point_analytics CASCADE");
  let s = await srv("opcional");
  try {
    const a = aparelho(BASE), b = aparelho(BASE);
    // sem cadastro, em opcional: entra só com a senha
    assert.deepEqual((await a.req("POST", "/api/entrar", { login: "eric", senha: "senhaforte1", etapas: true })).j, { ok: true });
    assert.equal((await b.req("POST", "/api/entrar", { login: "eric", senha: "senhaforte1", etapas: true })).status, 200);
    assert.equal((await a.req("GET", "/api/me")).j.duas_etapas_ativo, false);
    // pelo Perfil: senha errada não gera QR
    assert.equal((await a.req("POST", "/api/duas-etapas/iniciar", { senha: "errada" })).status, 400);
    const qr = (await a.req("POST", "/api/duas-etapas/iniciar", { senha: "senhaforte1" })).j;
    assert.match(qr.svg, /^<svg/); assert.match(qr.endereco, /^otpauth:\/\/totp\/Point%20Analytics%3Aeric\?secret=/);
    assert.equal((await a.req("POST", "/api/duas-etapas/ativar", { codigo: "000000" })).status, 400);
    const at = await a.req("POST", "/api/duas-etapas/ativar", { codigo: totp(qr.chave) });
    assert.equal(at.j.reserva.length, 8);
    assert.equal((await a.req("GET", "/api/me")).j.duas_etapas_ativo, true, "quem ativou continua dentro, com sessão nova");
    assert.equal((await b.req("GET", "/api/me")).status, 401, "o outro aparelho cai");

    // login agora pede o código; sem ele não há sessão
    const c = aparelho(BASE);
    assert.equal((await c.req("POST", "/api/entrar", { login: "eric", senha: "senhaforte1" })).status, 401, "app antigo sem a tela do código");
    assert.deepEqual((await c.req("POST", "/api/entrar", { login: "eric", senha: "senhaforte1", etapas: true })).j, { etapa: "codigo" });
    assert.equal((await c.req("GET", "/api/me")).status, 401);
    assert.equal((await c.req("GET", "/api/etapa")).j.etapa, "codigo");
    assert.equal((await c.req("POST", "/api/etapa/confirmar", { codigo: "123456" })).status, 400);
    assert.equal((await c.req("POST", "/api/etapa/confirmar", { codigo: at.j.reserva[0] })).status, 200);
    assert.equal((await c.req("GET", "/api/me")).status, 200);
    // código de reserva não vale duas vezes
    const d = aparelho(BASE);
    await d.req("POST", "/api/entrar", { login: "eric", senha: "senhaforte1", etapas: true });
    assert.equal((await d.req("POST", "/api/etapa/confirmar", { codigo: at.j.reserva[0] })).status, 400);
    assert.equal((await d.req("POST", "/api/etapa/confirmar", { codigo: totp(qr.chave, 1) })).status, 200, "código do autenticador");

    // segundo Master e um usuário de leitura
    assert.equal((await a.req("POST", "/api/usuarios", { nome: "Ana", login: "ana", papel: "master" })).status, 201);
    assert.equal((await a.req("POST", "/api/usuarios", { nome: "Leo", login: "leo", papel: "leitura" })).status, 201);
    // contas novas nascem com senha provisória; aqui elas já criaram a própria (o fluxo da provisória está em codigoSenha.api.test.mjs)
    for (const [login, senha] of [["ana", "senhaforte2"], ["leo", "senhaforte3"]])
      await banco.query("UPDATE point_analytics.usuarios SET senha_hash = $2, senha_provisoria_ate = null WHERE login = $1", [login, gerarHash(senha)]);
    await s.parar();

    // obrigatoria: Master sem cadastro cadastra logo depois da senha; leitura não muda
    s = await srv("obrigatoria");
    const ana = aparelho(BASE);
    assert.deepEqual((await ana.req("POST", "/api/entrar", { login: "ana", senha: "senhaforte2", etapas: true })).j, { etapa: "cadastrar" });
    assert.equal((await ana.req("POST", "/api/etapa/confirmar", { codigo: "123456" })).status, 400, "etapa cadastrar não serve para confirmar");
    const qa = (await ana.req("POST", "/api/duas-etapas/iniciar", {})).j;
    const qa2 = (await ana.req("POST", "/api/duas-etapas/iniciar", {})).j;
    assert.equal(qa.chave, qa2.chave, "recarregar no meio mostra o mesmo QR");
    assert.equal((await ana.req("POST", "/api/duas-etapas/ativar", { codigo: totp(qa.chave) })).j.reserva.length, 8);
    assert.equal((await ana.req("GET", "/api/me")).j.login, "ana");
    const leo = aparelho(BASE);
    assert.deepEqual((await leo.req("POST", "/api/entrar", { login: "leo", senha: "senhaforte3", etapas: true })).j, { ok: true });
    assert.equal((await leo.req("GET", "/api/duas-etapas")).status, 403);
    assert.equal((await leo.req("POST", "/api/duas-etapas/iniciar", { senha: "senhaforte3" })).status, 403);

    // Master zera a Ana: ela sai e cadastra de novo
    const eric = aparelho(BASE);
    await eric.req("POST", "/api/entrar", { login: "eric", senha: "senhaforte1", etapas: true });
    await eric.req("POST", "/api/etapa/confirmar", { codigo: at.j.reserva[1] });
    const ids = (await eric.req("GET", "/api/usuarios")).j;
    const idAna = ids.find((u) => u.login === "ana").id, idEric = ids.find((u) => u.login === "eric").id;
    assert.deepEqual((await eric.req("GET", "/api/duas-etapas")).j.cadastrados.sort(), [idAna, idEric].sort());
    assert.equal((await eric.req("POST", `/api/usuarios/${idEric}/zerar-duas-etapas`)).status, 400, "não zera o próprio");
    assert.equal((await eric.req("POST", `/api/usuarios/${idAna}/zerar-duas-etapas`)).status, 200);
    assert.equal((await ana.req("GET", "/api/me")).status, 401);
    assert.deepEqual((await ana.req("POST", "/api/entrar", { login: "ana", senha: "senhaforte2", etapas: true })).j, { etapa: "cadastrar" });
    await s.parar();

    // desligada: saída de emergência, entra só com a senha
    s = await srv("desligada");
    const e2 = aparelho(BASE);
    assert.deepEqual((await e2.req("POST", "/api/entrar", { login: "eric", senha: "senhaforte1", etapas: true })).j, { ok: true });
  } finally { await s.parar(); await banco.end(); }
});
