@echo off
REM Coleta o dia anterior (Pre-Caju e Shows) e envia ao Point Analytics. Usado pelo Agendador de Tarefas.
cd /d "%~dp0"
if not exist logs mkdir logs
node coletor.mjs diario >> logs\diario.log 2>&1
