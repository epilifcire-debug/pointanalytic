@echo off
REM Coleta o dia anterior dos Shows e envia ao Point Analytics. Usado pelo Agendador de Tarefas.
REM Quando o Pre-Caju voltar a vender, tire o "--op=SHOWS" para coletar as duas operacoes.
cd /d "%~dp0"
if not exist logs mkdir logs
node coletor.mjs diario --op=SHOWS >> logs\diario.log 2>&1
