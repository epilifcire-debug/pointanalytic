# Point Analytics

Vendas, conferência e fechamento diário do Point do Ingresso. PWA instalável. EFCsys.

- **Stack:** React 19 + TypeScript + Vite, Supabase (Postgres, Auth, Storage, RLS), PWA (`vite-plugin-pwa`), servidor estático `server.mjs` na Shard Cloud.
- **Skills EFCsys:** `efcsys-standard`, `design-direction`, `ui-ux`, `pwa`, `supabase`, `security`, `shardcloud-deploy`.
- **Versão:** `package.json` → aparece no login e no menu, abaixo do "by: efcsys".

## Telas
| Rota | O que faz | Quem vê |
|---|---|---|
| `/dashboard` | totais do recorte, desempenho por evento, vendas por dia, resumo | todos |
| `/eventos`, `/tipos`, `/lotes` | comparação de eventos, tipos (dinâmicos) e lotes por setor/categoria; CSV | todos |
| `/financeiro` | conferência vendedor por vendedor (anterior / conferido e próximo / próximo) | Master, Financeiro |
| `/fechamento` | total do dia → vendedores por grupo → formas de pagamento → comparações → validação; fechar dia; CSV | Master, Financeiro |
| `/importar` | lê o PDF no navegador, mostra o que achou e importa | Master, Financeiro |
| `/historico` | relatórios importados, conferência de cada PDF, baixar/excluir | todos (baixar: Financeiro; excluir: Master) |
| `/admin/vendedores` | grupos, vendedores, apelidos e nomes novos para classificar | Master, RH |
| `/admin/usuarios` | criar usuário (login por usuário ou e-mail), perfil, senha | Master |

Filtros (período, operação, evento, setor, categoria, tipo) ficam na URL e se cruzam: cada lista só mostra opções que existem nos outros filtros.

## Leitura do PDF
`src/lib/parser.ts` lê o relatório **Vendas → Múltiplos Eventos Detalhado** ("Vendas por Evento sem Cortesias"): evento → setor/tag → categoria → lote, vendas por usuário e consolidado por forma de pagamento. Confere cada subtotal, o total de cada evento e os totais gerais; o que não bater vira aviso na importação e no fechamento.
- Precisa de PDF **com texto** (o do coletor/Playwright ou "Salvar como PDF" do Chrome). PDF do "Microsoft Print to PDF" é só imagem e é recusado com aviso.
- Teste: `npm test -- caminho/relatorio.txt` (texto extraído do PDF). Os textos de relatórios reais ficam em `scripts/fixtures/`, fora do Git.

## Rodar local
```bash
npm install
cp .env.example .env   # preencher com o projeto Supabase
npm run dev
```
Preview com dados de exemplo (sem Supabase): `npm run build:demo` e abrir `dist-demo/index.html` num servidor estático.

## Publicar na Shard Cloud
1. `npm run build` e enviar a pasta `dist/` junto (a Shard roda só `node server.mjs`, sem build).
2. Aplicação a partir deste repositório (`.shardcloud` já define `MAIN=server.mjs`, 512 MB).
3. Variáveis no painel (as mesmas do `.env`): `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_LOGIN_DOMAIN`. O `server.mjs` entrega esses valores em `/config.js`, então trocar o projeto Supabase não exige rebuild.
4. Conferir `/health` e entrar com o Admin Master.

Banco: ver `supabase/README.md`.

## Pendências conhecidas
- Coletor: falta o envio automático do PDF diário para o app (hoje o upload é pela tela Importar) e o `diario.js` às 00:05.
- Relatórios acumulados ficam guardados, mas o cálculo de movimento diário por diferença entre acumulados (snapshot/delta) ainda não foi feito.
- Agregações rodam no navegador; se um período passar de ~50 mil linhas de lote, mover para RPC no banco.
