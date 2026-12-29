# Point Analytics

Vendas, conferência e fechamento diário do Point do Ingresso. PWA instalável. EFCsys.

- **Stack:** React 19 + TypeScript + Vite (PWA), servidor Node sem framework (`server.mjs` + `server/`) e **Postgres da Shard Cloud** (banco `efcsys`, schema `point_analytics`).
- **Skills EFCsys:** `efcsys-standard`, `design-direction`, `ui-ux`, `pwa`, `security`, `shardcloud-deploy`.
- **Versão:** `package.json` → aparece no login e no menu, abaixo do "by: efcsys".

## Telas
| Rota | O que faz | Quem vê |
|---|---|---|
| `/dashboard` | totais do recorte, desempenho por evento, vendas por dia, resumo | todos |
| `/eventos`, `/tipos`, `/lotes` | comparação de eventos, tipos (dinâmicos) e lotes por setor/categoria; CSV | todos |
| `/financeiro` | conferência vendedor por vendedor (anterior / conferido e próximo / próximo) | Master, Financeiro |
| `/fechamento` | total do dia → vendedores por grupo → por evento (valor de cada evento e vendedor × evento) → formas de pagamento → comparações → validação; fechar dia; CSV | Master, Financeiro |
| `/importar` | lê o PDF no navegador, mostra o que achou e importa | Master, Financeiro |
| `/historico` | relatórios importados, conferência de cada PDF, baixar/excluir | todos (baixar: Financeiro; excluir: Master) |
| `/admin/vendedores` | grupos, vendedores, apelidos e nomes novos para classificar | Master, RH |
| `/admin/usuarios` | criar usuário (login por usuário ou e-mail), perfil, senha | Master |

Filtros (período, operação, evento, setor, categoria, tipo) ficam na URL e se cruzam: cada lista só mostra opções que existem nos outros filtros.

## Leitura do PDF
`src/lib/parser.ts` lê o relatório **Vendas → Múltiplos Eventos Detalhado** ("Vendas por Evento sem Cortesias"): evento → setor/tag → categoria → lote, vendas por usuário e consolidado por forma de pagamento. Confere cada subtotal, o total de cada evento e os totais gerais; o que não bater vira aviso na importação e no fechamento.
- Precisa de PDF **com texto** (o do coletor/Playwright ou "Salvar como PDF" do Chrome). PDF do "Microsoft Print to PDF" é só imagem e é recusado com aviso.
- Teste: `npm test -- caminho/relatorio.txt` (texto extraído do PDF). Os textos de relatórios reais ficam em `scripts/fixtures/`, fora do Git.

## Relatório por evento
O coletor também envia, para cada evento com venda no dia, o mesmo relatório com um evento só marcado (`report_imports.evento`). Ele não entra nos dashboards nem no fechamento (as views `v_vendas`/`v_pagamentos` leem só o relatório geral); serve para a tabela vendedor × evento (`v_pagamentos_evento`), que confere com o geral vendedor por vendedor. Detalhes em `docs/projetos/vendas-por-evento.md`.

## Banco (Postgres da Shard)
- Tudo fica no schema `point_analytics` do banco `efcsys` (o mesmo do app de preços, sem misturar tabelas).
- O servidor aplica `db/*.sql` sozinho ao subir, uma vez cada (tabela `point_analytics.migracoes`). Mudança de banco = novo arquivo `db/002_....sql`.
- PDFs originais não ficam no banco (desde a v0.4.0): o coletor salva cada um numa pasta do Google Drive (Drive para computador), por mês e por dia. O app guarda só os dados lidos. `report_files` só tem os PDFs antigos, até serem apagados.
- Só o servidor fala com o banco; o papel de cada usuário é conferido em cada rota da API (`server/api.mjs`).

| Papel | Pode |
|---|---|
| Admin Master | tudo; usuários; reabrir dia fechado; excluir importação |
| Admin Financeiro | importar PDF, conferir, fechar dia, ver valores por vendedor, abrir o PDF |
| Admin RH | cadastrar vendedores, apelidos e classificar nomes novos; não vê valores financeiros |
| Consulta | dashboards de vendas e histórico |

RH e Financeiro foram definidos aqui como proposta (a documentação deixava em aberto).

**Login:** usuário ou e-mail + senha (hash scrypt). Sessão em cookie HttpOnly guardada no banco: desativar ou trocar a senha de alguém derruba a sessão na hora. 5 erros seguidos bloqueiam o IP por 15 minutos.

**Admin Master inicial:** se não houver nenhum Master, o servidor cria a partir de `ADMIN_USUARIO`/`ADMIN_EMAIL`/`ADMIN_SENHA_HASH`. Gere o hash no seu PC com `node scripts/gerar-senha.mjs "sua senha"`.

## Rodar local
```bash
npm ci --include=dev   # o .npmrc pula as ferramentas de montar (vite, typescript) na Shard
cp .env.example .env   # DATABASE_URL de um Postgres local (DATABASE_SSL=false) e o hash da senha
npm run build && node --env-file=.env server.mjs   # app + API em http://localhost:80 (ou PORT)
```
Preview com dados de exemplo (sem Supabase): `npm run build:demo` e abrir `dist-demo/index.html` num servidor estático.

## Publicar na Shard Cloud
1. **Regra:** mudou o código da tela, rode `npm run build` e commite o `dist/` junto. A Shard **não monta** o app: só roda `node server.mjs` (montar a cada subida chegava a 368 MB de pico em 512 MB; só rodando fica em ~60 MB).
2. Aplicação Node a partir deste repositório, branch `main` (`.shardcloud`: `MAIN=server.mjs`, 512 MB).
3. Comando de início no painel: `node server.mjs` (sem `npm run build`).
4. Variáveis no painel: as do `.env.example` (`DATABASE_URL`, `DATABASE_SSL`, `ADMIN_*`, `NODE_ENV`, `APP_SECRET`; `SMTP_*` para o código de senha por e-mail).
5. Conferir nos logs `Banco: aplicado ...` e a versão, abrir `/health` (JSON com `"banco": true`; 503 se o banco cair) e entrar.

Testes de API (Postgres local): `TESTE_DB=postgres://... npm run test:api`. Mapa de dados (LGPD): `docs/dados.md`.

## Pendências conhecidas
- Coletor: falta o envio automático do PDF diário para o app (hoje o upload é pela tela Importar) e o `diario.js` às 00:05.
- Relatórios acumulados ficam guardados, mas o cálculo de movimento diário por diferença entre acumulados (snapshot/delta) ainda não foi feito.
- Agregações rodam no navegador; se um período passar de ~50 mil linhas de lote, mover para RPC no banco.
