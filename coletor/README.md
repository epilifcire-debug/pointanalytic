# Coletor do Point Analytics

Faz o papel dos dois bots antigos num só: **coleta** o relatório do dia no Point do Ingresso Admin
(Vendas → Múltiplos Eventos Detalhado, sem cortesias) e **envia** o PDF ao Point Analytics.

- Uma coleta por dia e por operação (Pré-Caju e Shows), com os eventos de `eventos.json`.
- Depois do relatório geral, um relatório **por evento** que teve venda no dia (o mesmo relatório com um evento só marcado). É ele que mostra quanto cada vendedor vendeu em cada evento. Arquivo: `relatorio-AAAA-MM-DD--nome-do-evento.pdf`, na pasta do dia.
- PDFs com texto numa pasta por dia: `relatorios/OPERACAO/AAAA/MM-mes/DD/` com o geral (`relatorio-AAAA-MM-DD.pdf`) e um por evento (`relatorio-AAAA-MM-DD--evento.pdf`). PDFs antigos que estavam direto na pasta do mês são movidos para a pasta do dia quando aquele dia roda de novo.
- PDF que já existe não é gerado de novo; dia que já está no app não é duplicado; dia sem vendas é pulado.
- Erro num dia não para os outros; prints do erro ficam em `logs/`.

## Primeiro uso (Windows)
```powershell
cd coletor
npm install
copy .env.example .env   # preencha o login do admin e o usuário "coletor" do Point Analytics
node coletor.mjs historico 2026-04-13 2026-04-14 --sem-envio   # teste: gera só 2 dias, sem enviar
```
Para ver o navegador trabalhando no teste, ponha `HEADLESS=false` no `.env`.

## Rodar sozinho todo dia (Agendador de Tarefas)
```powershell
powershell -ExecutionPolicy Bypass -File .\agendar.ps1
```
Agenda `rodar-diario.cmd` para 00:05 (coleta o dia anterior). Se o PC estiver desligado nesse horário, roda assim que ligar.
Log em `logs\diario.log`. Para testar na hora: `Start-ScheduledTask -TaskName "Point Analytics - Coletor"`.

## Comandos
| Comando | O que faz |
|---|---|
| `npm run diario` | ontem, Pré-Caju e Shows |
| `npm run historico -- 2026-04-13` | de 13/04/2026 até ontem |
| `npm run historico -- 2026-09-08 2026-10-12` | um intervalo |
| `npm run enviar -- 2026-04-13 2026-04-30` | só envia PDFs que já estão na pasta |

Opções: `--op=PRECAJU` (ou `SHOWS`), `--sem-envio`, `--forcar` (gera de novo mesmo se o PDF existe), `--sem-eventos` (só o geral).

Para completar os relatórios por evento de dias que já foram coletados, rode o `historico` do período de novo: o geral que já está na pasta não é gerado outra vez, só os por evento que faltam.

## Teste automático
`npm run teste` roda contra um admin falso (login, filtro de data, seleção, cortesia, relatório).
Com `PA_URL/PA_LOGIN/PA_SENHA` de um Point Analytics local, testa também o envio.
