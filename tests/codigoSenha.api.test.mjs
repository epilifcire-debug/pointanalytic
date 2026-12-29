// Recuperar senha por código, senha provisória e servidor (health, CSP, 404). Rode com Postgres local:
// TESTE_DB=postgres://... node --test tests/codigoSenha.api.test.mjs (com o dist/ já gerado)
import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import pg from "pg";
import { gerarHash } from "../server/senha.mjs";
import { aparelho, subir } from "./harness.mjs";

const url = process.env.TESTE_DB;
const PORTA = 3918, BASE = `http://127.0.0.1:${PORTA}`, SEGREDO = "segredo-de-teste-123456";
const env = { DATABASE_URL: url, DATABASE_SSL: "false", ADMIN_USUARIO: "eric", ADMIN_EMAIL: "eric@teste.dev", ADMIN_SENHA_HASH: gerarHash("senhaforte1"),
  APP_SECRET: SEGREDO, DUAS_ETAPAS: "desligada", NODE_ENV: "test" };

// o código não fica no banco: acha pelo HMAC (1 milhão de tentativas, ~1 s)
function descobrir(usuarioId, hash) {
  for (let i = 0; i < 1e6; i++) {
    const c = String(i).padStart(6, "0");
    if (createHmac("sha256", SEGREDO).update(`senha:${usuarioId}:${c}`).digest("hex") === hash) return c;
  }
  throw new Error("código não encontrado");
}
const pausa = (ms) => new Promise((r) => setTimeout(r, ms)); // o código é gerado logo depois da resposta

test("recuperar senha, provisória e servidor", { skip: !url }, async () => {
  const banco = new pg.Pool({ connectionString: url });
  await banco.query("DROP SCHEMA IF EXISTS point_analytics CASCADE");
  const s = await subir("node", ["server.mjs"], { cwd: new URL("..", import.meta.url).pathname, env, porta: PORTA });
  try {
    // servidor
    const h = await fetch(BASE + "/health");
    assert.equal(h.status, 200); assert.equal((await h.json()).banco, true);
    assert.match(h.headers.get("content-security-policy"), /script-src 'self' 'wasm-unsafe-eval'/);
    assert.match(h.headers.get("strict-transport-security"), /max-age=31536000/);
    assert.equal((await fetch(BASE + "/dashboard")).status, 200);
    assert.equal((await fetch(BASE + "/admin/usuarios")).status, 200);
    assert.equal((await fetch(BASE + "/nao-existe")).status, 404);

    const eric = (await banco.query("SELECT id FROM point_analytics.usuarios WHERE login = 'eric'")).rows[0].id;
    const ultimo = async () => (await banco.query("SELECT * FROM point_analytics.codigos_senha WHERE usuario_id = $1 ORDER BY id DESC LIMIT 1", [eric])).rows[0];
    const a = aparelho(BASE), b = aparelho(BASE);
    assert.equal((await b.req("POST", "/api/entrar", { login: "eric", senha: "senhaforte1", etapas: true })).status, 200, "sessão antiga em outro aparelho");

    // pedido responde igual para conta que não existe
    assert.deepEqual((await a.req("POST", "/api/senha/pedir", { login: "ninguem" })).j, { ok: true });
    assert.deepEqual((await a.req("POST", "/api/senha/pedir", { login: "ERIC@teste.dev" })).j, { ok: true }, "aceita o e-mail, sem diferenciar maiúsculas");
    await pausa(300);
    let r = await ultimo();
    assert.ok(r && !r.usado && r.tentativas === 0);
    assert.doesNotMatch(r.codigo_hash, /^\d{6}$/, "só o HMAC no banco");
    const cod = descobrir(eric, r.codigo_hash);
    const errado = cod === "000000" ? "111111" : "000000";

    assert.equal((await a.req("POST", "/api/senha/verificar", { login: "eric", codigo: errado })).status, 400);
    assert.equal((await a.req("POST", "/api/senha/verificar", { login: "eric", codigo: cod })).status, 200);
    assert.equal((await ultimo()).tentativas, 1, "acerto não conta como erro");
    assert.equal((await a.req("POST", "/api/senha/confirmar", { login: "eric", codigo: cod, senha: "curta" })).status, 400);
    assert.equal((await a.req("POST", "/api/senha/confirmar", { login: "eric", codigo: cod, senha: "senhanova22" })).status, 200);
    assert.equal((await b.req("GET", "/api/me")).status, 401, "sessões antigas caíram");
    assert.equal((await a.req("POST", "/api/senha/confirmar", { login: "eric", codigo: cod, senha: "outrasenha3" })).status, 400, "código gasto");
    assert.equal((await a.req("POST", "/api/entrar", { login: "eric", senha: "senhaforte1", etapas: true })).status, 401);
    assert.equal((await a.req("POST", "/api/entrar", { login: "eric", senha: "senhanova22", etapas: true })).status, 200);

    // errou a senha até travar, recupera pelo código e entra direto
    await banco.query("DELETE FROM point_analytics.codigos_senha");
    for (let i = 0; i < 10; i++) await a.req("POST", "/api/entrar", { login: "eric", senha: "errada", etapas: true });
    assert.match((await a.req("POST", "/api/entrar", { login: "eric", senha: "senhanova22", etapas: true })).j.erro, /Muitas tentativas/);
    await a.req("POST", "/api/senha/pedir", { login: "eric" }); await pausa(300);
    const c0 = descobrir(eric, (await ultimo()).codigo_hash);
    assert.equal((await a.req("POST", "/api/senha/confirmar", { login: "eric", codigo: c0, senha: "senhanova33" })).status, 200);
    assert.equal((await a.req("POST", "/api/entrar", { login: "eric", senha: "senhanova33", etapas: true })).status, 200, "trava saiu");

    // 5 erros matam o código; pedir de novo invalida o anterior
    await banco.query("DELETE FROM point_analytics.codigos_senha");
    await a.req("POST", "/api/senha/pedir", { login: "eric" }); await pausa(300);
    const c1 = descobrir(eric, (await ultimo()).codigo_hash);
    await a.req("POST", "/api/senha/pedir", { login: "eric" }); await pausa(300);
    const c2 = descobrir(eric, (await ultimo()).codigo_hash);
    if (c1 !== c2) assert.equal((await a.req("POST", "/api/senha/verificar", { login: "eric", codigo: c1 })).status, 400, "só o último vale");
    const ruim = c2 === "999999" ? "888888" : "999999";
    for (let i = 0; i < 5; i++) await a.req("POST", "/api/senha/verificar", { login: "eric", codigo: ruim });
    assert.match((await a.req("POST", "/api/senha/verificar", { login: "eric", codigo: c2 })).j.erro, /venceu ou foi bloqueado/);
    // limite: 3 por hora por conta (já foram 2 nesta rodada)
    await a.req("POST", "/api/senha/pedir", { login: "eric" }); await pausa(300);
    await a.req("POST", "/api/senha/pedir", { login: "eric" }); await pausa(300);
    assert.equal(Number((await banco.query("SELECT count(*) FROM point_analytics.codigos_senha WHERE usuario_id = $1", [eric])).rows[0].count), 3);

    // provisória: Master cria conta; quem entra com ela só cria a senha nova
    const cr = await a.req("POST", "/api/usuarios", { nome: "Fulano Teste", login: "fulano", email: "fulano@teste.dev", papel: "financeiro" });
    assert.equal(cr.status, 201); assert.match(cr.j.provisoria, /^\d{6}$/);
    const f = aparelho(BASE);
    assert.equal((await f.req("POST", "/api/entrar", { login: "fulano", senha: cr.j.provisoria, etapas: true })).status, 200);
    assert.equal((await f.req("GET", "/api/me")).j.trocar_senha, true);
    assert.equal((await f.req("GET", "/api/grupos")).status, 403, "bloqueado até criar a senha");
    assert.equal((await f.req("POST", "/api/minha-senha", { senha: "fulano12345" })).status, 200);
    assert.equal((await f.req("GET", "/api/me")).j.trocar_senha, false);
    assert.equal((await f.req("GET", "/api/grupos")).status, 200);

    // sem e-mail no pedido (app antigo), a edição mantém o e-mail
    assert.equal((await a.req("PATCH", `/api/usuarios/${(await banco.query("SELECT id FROM point_analytics.usuarios WHERE login = 'fulano'")).rows[0].id}`, { nome: "Fulano Teste", papel: "financeiro", ativo: true })).status, 200);
    assert.equal((await banco.query("SELECT email FROM point_analytics.usuarios WHERE login = 'fulano'")).rows[0].email, "fulano@teste.dev");

    // redefinir pelo Master: provisória nova, a pessoa sai; vencida não entra
    const id = (await banco.query("SELECT id FROM point_analytics.usuarios WHERE login = 'fulano'")).rows[0].id;
    const rd = await a.req("POST", `/api/usuarios/${id}/senha`, {});
    assert.match(rd.j.provisoria, /^\d{6}$/);
    assert.equal((await f.req("GET", "/api/me")).status, 401);
    await banco.query("UPDATE point_analytics.usuarios SET senha_provisoria_ate = now() - interval '1 minute' WHERE id = $1", [id]);
    assert.match((await f.req("POST", "/api/entrar", { login: "fulano", senha: rd.j.provisoria, etapas: true })).j.erro, /venceu/);
    // sessão aberta com a provisória cai quando ela vence
    const g = aparelho(BASE);
    await banco.query("UPDATE point_analytics.usuarios SET senha_provisoria_ate = now() + interval '1 hour' WHERE id = $1", [id]);
    assert.equal((await g.req("POST", "/api/entrar", { login: "fulano", senha: rd.j.provisoria, etapas: true })).status, 200);
    await banco.query("UPDATE point_analytics.usuarios SET senha_provisoria_ate = now() - interval '1 minute' WHERE id = $1", [id]);
    assert.equal((await g.req("GET", "/api/me")).status, 401);
    // e-mail opcional e validado na edição
    assert.equal((await a.req("PATCH", `/api/usuarios/${id}`, { nome: "Fulano Teste", email: "nao-e-email", papel: "financeiro", ativo: true })).status, 400);
    assert.equal((await a.req("PATCH", `/api/usuarios/${id}`, { nome: "Fulano Teste", email: "", papel: "financeiro", ativo: true })).status, 200);
    assert.equal((await banco.query("SELECT email FROM point_analytics.usuarios WHERE id = $1", [id])).rows[0].email, null);
  } finally {
    await s.parar(); await banco.end();
  }
});
