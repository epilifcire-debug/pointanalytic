# Duas etapas para o Admin Master
Status: programado e testado na branch `duas-etapas` (29/12/2026); falta publicar, o Eric cadastrar o celular e ligar `obrigatoria`

## Problema e objetivo
Regra do Eric (28/12/2026): Admin e Admin Master entram só com senha **e** código do Google Authenticator. No Point Analytics o único papel de administração é o **Admin Master** (financeiro, RH e leitura não mudam). Mesmo modelo do Técnica Gestão (piloto), descrito em `tecnica-gestao/docs/projetos/duas-etapas.md`.

## Fora do escopo
Duas etapas para financeiro, RH e leitura; passkey; "lembrar aparelho" (a sessão já dura 30 dias); recuperar senha sozinho (continua com o Master, em Usuários).

## Como funciona
Variável `DUAS_ETAPAS`: `opcional` (padrão: só quem já cadastrou), `obrigatoria` (Master sem cadastro cadastra logo depois da senha), `desligada` (emergência).

| Rota | Quem | O que faz |
|---|---|---|
| `POST /api/entrar` | todos | senha certa de Master cobrado: sem sessão; abre a etapa (cookie `pa_etapa`, 10 min) e responde `etapa: codigo` ou `cadastrar` |
| `GET /api/etapa` | etapa aberta | qual etapa este navegador tem (a página recarregou no meio) |
| `POST /api/etapa/confirmar` | etapa `codigo` | autenticador ou código de reserva → sessão |
| `POST /api/duas-etapas/iniciar` | etapa `cadastrar`, ou Master logado + senha (+ código atual, se já tem) | QR (SVG feito no servidor), endereço `otpauth://` e chave |
| `POST /api/duas-etapas/ativar` | os mesmos | primeiro código → ativa, derruba as outras sessões e devolve 8 códigos de reserva (uma vez) |
| `GET /api/duas-etapas` | Master | ativo, códigos de reserva restantes, modo e quem já cadastrou |
| `POST /api/usuarios/:id/zerar-duas-etapas` | Master, para outro | apaga o cadastro e derruba as sessões da pessoa |

Telas: passo do código no ingresso do login (com "usar código de reserva"), cadastro com QR, botão "Abrir no autenticador" e chave para copiar; cartão no Perfil; etiqueta e botão "Zerar" em Usuários.

## Regras (iguais ao Técnica)
- R1. Sessão de Master cobrado só vale se nasceu com a segunda etapa (conferido em `usuarioDaSessao`, caminho de toda rota). Ligar `obrigatoria` derruba sessões antigas de Master.
- R2. TOTP SHA-1, 6 números, 30 s, um passo de tolerância; o mesmo passo não vale duas vezes.
- R3. 5 erros matam a etapa; 10 erros em 15 min ou 30 em 24 h travam o autenticador da pessoa (a reserva continua valendo).
- R4. Reserva: 10 caracteres, uso único, só o hash no banco.
- R5. Segredo cifrado (AES-256-GCM) com `APP_SECRET` ou, sem ele, derivado do `DATABASE_URL`.
- R6. Trocar de celular pede senha e código atual (ou reserva); o antigo vale até o novo ser confirmado.
- R7. Ninguém zera as próprias duas etapas por Usuários.

## Dados
`db/007_duas_etapas.sql` (coluna `sessoes.duas_etapas`) e tabelas criadas ao subir por `server/duasEtapas.mjs`: `duas_etapas`, `codigos_reserva`, `etapas_pendentes`, `erros_2fa`, todas em `point_analytics`. Nada é apagado nem transformado. Pacote novo: `uqr` (desenha o QR, sem dependências).

## Riscos e como voltar atrás
- Perder celular e reserva: outro Master zera; Master único: `DUAS_ETAPAS=desligada`, entrar, cadastrar de novo no Perfil e voltar a variável.
- Quem já tem a senha do Master sem cadastro pode cadastrar antes dele: cadastrar logo depois de publicar.
- Voltar ao deploy anterior é seguro: as tabelas novas ficam sem uso.

## Testes
`npm run test:duas-etapas` com `TESTE_DB` (vetores da RFC 6238, regras no banco e a API inteira nos três modos).
