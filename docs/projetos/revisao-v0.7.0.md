# Revisão de padrões, visual e dinamismo (v0.7.0)
Status: em branch `revisao-v0.7.0`, esperando o sim do Eric para publicar (29/12/2026). Nível Leve (mexe em login e senha).

## Problema e objetivo
Conferência contra o EFCsys.md (29/12): faltavam abertura animada, recuperar senha por código, mapa de dados, aviso de versão com identidade, /health 503 e cabeçalhos CSP/HSTS, base de celular (dvh, hover só com mouse) e o pico de memória ao subir (a Shard montava o app a cada subida: pico 368 MB em 512 MB). O Eric escolheu "Tudo", com as 5 ideias de dinamismo.

## Fora do escopo
Bot de WhatsApp; código automático ao criar conta com e-mail; mudar papéis ou telas de relatório.

## Como funciona
**Recuperar senha (sem bot → e-mail).** `POST /api/senha/pedir {login}` gera 6 números (`randomInt`), guarda só `HMAC(APP_SECRET, usuario:codigo)` em `codigos_senha`, vale 10 min, 5 erros, só o último vale, 3 pedidos/hora por conta e 10 por origem; manda para o e-mail da conta por SMTP (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USUARIO`, `SMTP_SENHA`, `EMAIL_REMETENTE`). Resposta sempre igual. `POST /api/senha/verificar` confere sem gastar (animação). `POST /api/senha/confirmar` confere de novo, grava a senha, gasta o código, derruba sessões e etapas abertas. Depois a tela faz o login normal com a senha nova: o Master ainda passa pelo Google Authenticator.
**Sem e-mail.** O Master redefine em Usuários: o servidor gera uma provisória de 6 números, mostrada uma vez, vale 48 h (`usuarios.senha_provisoria_ate`). Quem entra com ela só acessa `GET /api/me`, `POST /api/minha-senha` e `POST /api/sair` até criar a senha nova (tela obrigatória). Conta nova nasce do mesmo jeito. E-mail opcional no cadastro e na edição.
**Abertura.** `abertura.html` do efcsys-skills no `index.html` (só CSS, aparece depois de 300 ms, "Tentar de novo" aos 10 s), com `abrirApp("persiana")` quando o painel monta e sem animação no login e nas telas de erro. Substitui o splash antigo.
**Servidor.** `/health` responde JSON e 503 com o banco fora. CSP (hash dos scripts do index calculado ao subir), HSTS. Endereço que não é rota do app responde 404 (a tela 404 continua do app).
**Memória.** `dist/` volta para o repo; a Shard só roda `node server.mjs` (comando do painel muda junto) e `.npmrc` não instala as ferramentas de montar. Regra: mudou o código, `npm run build` e commitar `dist/`.
**Dinamismo (só CSS, parado com "reduzir movimento").** Números do painel rolam; barras crescem em sequência; carimbo "CONFERIDO" na Conferência; canhoto rasga com visto ao fechar o dia; esqueleto em forma de ingresso.

## Riscos
CSP bloquear algo (leitor de PDF): `worker-src 'self' blob:`, `wasm-unsafe-eval`; testar Importar. Shard copiar só parte dos arquivos no deploy (aconteceu no Wine): conferir arquivo a arquivo depois.

## Testes
`npm test`, `npm run test:duas-etapas`, teste novo `tests/codigoSenha.test.mjs` em Postgres local (pedir/verificar/confirmar, limites, provisória vencida, rotas bloqueadas). Memória medida no container.
