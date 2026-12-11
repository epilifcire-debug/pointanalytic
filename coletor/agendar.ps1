# Agenda o coletor para rodar todo dia às 00:05 (coleta o dia anterior).
# Rodar UMA vez, no PowerShell, dentro da pasta coletor:   powershell -ExecutionPolicy Bypass -File .\agendar.ps1
# Se o PC estiver desligado às 00:05, roda assim que ligar (StartWhenAvailable).
$pasta = $PSScriptRoot
$acao = New-ScheduledTaskAction -Execute "$pasta\rodar-diario.cmd" -WorkingDirectory $pasta
$quando = New-ScheduledTaskTrigger -Daily -At 00:05
$config = New-ScheduledTaskSettingsSet -StartWhenAvailable -WakeToRun -ExecutionTimeLimit (New-TimeSpan -Hours 2) -RestartCount 2 -RestartInterval (New-TimeSpan -Minutes 15)
Register-ScheduledTask -TaskName "Point Analytics - Coletor" -Action $acao -Trigger $quando -Settings $config -Description "Baixa o relatório do dia anterior no admin e envia ao Point Analytics" -Force | Out-Null
Write-Host "Agendado: todo dia às 00:05. Log em $pasta\logs\diario.log"
Write-Host "Testar agora:  Start-ScheduledTask -TaskName 'Point Analytics - Coletor'"
