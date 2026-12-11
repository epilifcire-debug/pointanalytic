# Perfil visual — Point Analytics

## Assunto
- Produto: BI e fechamento diário das vendas de ingressos do Point do Ingresso (Pré-Caju e shows).
- Quem usa: financeiro no fechamento diário (desktop, tabelas densas); gestão olhando o painel no celular; RH cadastrando vendedores.
- Vocabulário: ingresso, lote, setor/tag (VALE ABADA, ARENA), combo, pacote, comissário, PDV, bilheteria, fechamento, conferido.

## Identidade
- Referência aprovada no projeto: tema escuro azul-marinho com destaque ciano, assinatura EFCsys.
- Elemento memorável (um só): **picote de ingresso** — linha tracejada com recortes laterais separando o canhoto. Usado no login, nas telas de erro (código no canhoto, "não validado"), na faixa de KPIs do dashboard e no total por forma de pagamento do fechamento.
- Tom: técnico, sóbrio, direto.
- Retirados da referência por serem sinais genéricos: brilho neon nos cartões, gradiente radial no fundo, glassmorphism na barra lateral, hover que levanta cartão.

## Cores
| Nome | Hex | Papel |
|---|---|---|
| Fundo | #07111F | 60% |
| Superfície | #0D1A2C / #13243B | 30% (cartões, menu, linhas de subtotal) |
| Texto | #E8F1FB / #93A8C0 | principal / secundário |
| Destaque | #20D7FF | ações, item ativo, barras, foco (10%) |
| Apoio | #2BD49B / #F5B342 / #FF7A7A | confere / pendente / divergência |

## Tipografia
- Títulos e números grandes: **Barlow Condensed** — grotesca estreita de sinalização e impressão de bilhetes; cabe valor em reais grande em cartão estreito.
- Interface: **Barlow** — mesma família, larga e legível, números tabulares nas tabelas.
- Pesos: 400 / 500 / 600. Corpo 16px, tabelas 15px, meta 13px.

## Padrões de página
| Rota | Padrão |
|---|---|
| /dashboard | dashboard |
| /eventos, /tipos, /lotes, /historico | lista / tabela com filtros |
| /financeiro | detalhe com navegação sequencial + lista |
| /fechamento | relatório (tabela agrupada + resumo) |
| /importar | formulário em etapas (escolher → revisar → confirmar) |
| /admin/* | configurações / cadastro com painel lateral |

## Movimento
- Só resposta a ação: painel lateral entra em 200ms, barras escalam em 300ms. Sem ColorBends, sem fundo animado.

## Acessibilidade e voz
- WCAG 2.1 AA, alvo de toque 44px, foco visível ciano, `prefers-reduced-motion` respeitado.
- Voz direta, sentence case, botões com verbo ("Fechar dia", "Conferido e próximo").
- Ícones: Lucide.

## Validação
- Screenshots 375, 720, 900, 1024, 1280 e 1440px conferidos em 11/12/2026 (valores na casa dos milhões cabem) (dashboard, fechamento, conferência, vendedores, 404, login). Aprovação do Eric: pendente.
