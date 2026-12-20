#!/usr/bin/env bash
# Simulación de Windows limitada a la cuenta interactiva, sin elevación.
set -euo pipefail
if (( $# > 1 )); then echo "Se admite una sola operación." >&2; exit 2; fi
cd "$(dirname "${BASH_SOURCE[0]}")/.."
[[ "$(git branch --show-current)" == agentes-tbcweb ]]
[[ "$(git remote get-url origin)" == https://github.com/Liquenson/tbcourcompany.git ]]
[[ "$PWD" == /home/liquenson/workspace/tbcourcompany ]]
case "${1:-status}" in
  status|install|test|disable) ;;
  *) echo 'Uso: windows-schedule.sh status|install|test|disable' >&2; exit 2 ;;
esac
# Las variables del bloque entre comillas simples se expanden en PowerShell.
# shellcheck disable=SC2016
powershell.exe -NoProfile -NonInteractive -Command "\$mode='${1:-status}';"'
$ErrorActionPreference = "Stop"
$name = "TBC Our Company - Media Plan"
$exe = Join-Path $env:SystemRoot "System32\wsl.exe"
$arguments = "--distribution Ubuntu-22.04 --cd /home/liquenson/workspace/tbcourcompany --exec bash -c `"test x`$(git branch --show-current) = xagentes-tbcweb && exec bash scripts/windows-media.sh plan`""
$root = "\"
$task = Get-ScheduledTask -TaskPath $root | Where-Object { $_.TaskName -eq $name }
if (!$task -and $mode -eq "install") {
  $action = New-ScheduledTaskAction -Execute $exe -Argument $arguments
  $trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(15) -RepetitionInterval (New-TimeSpan -Minutes 15)
  $settings = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Minutes 12) -RestartCount 2 -RestartInterval (New-TimeSpan -Minutes 2)
  $principal = New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive -RunLevel Limited
  Register-ScheduledTask -TaskName $name -TaskPath $root -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Description "TBC simulation only. Local inventory and cache reports." | Out-Null
  $task = Get-ScheduledTask -TaskName $name -TaskPath $root
}
if (!$task) { throw "No se ha registrado la tarea" }

# La tarea registrada puede mostrar el nombre corto. Comprobar el SID del XML.
[xml]$xml = Export-ScheduledTask -TaskName $name -TaskPath $root
$trigger = $task.Triggers[0]
$settings = $task.Settings
if ($task.Actions.Count -ne 1 -or $task.Actions[0].Execute -ne $exe -or
    $task.Actions[0].Arguments -cne $arguments -or $task.Principal.RunLevel -ne "Limited" -or
    $task.Principal.LogonType -ne "Interactive" -or
    $xml.Task.Principals.Principal.UserId -ne [Security.Principal.WindowsIdentity]::GetCurrent().User.Value -or
    $task.Triggers.Count -ne 1 -or $trigger.CimClass.CimClassName -ne "MSFT_TaskTimeTrigger" -or
    !$trigger.Enabled -or $trigger.EndBoundary -or $trigger.Repetition.Duration -or
    $trigger.Repetition.Interval -ne "PT15M" -or $settings.MultipleInstances -ne "IgnoreNew" -or
    !$settings.StartWhenAvailable -or $settings.ExecutionTimeLimit -ne "PT12M" -or
    $settings.RestartCount -ne 2 -or $settings.RestartInterval -ne "PT2M") {
  throw "La tarea existente tiene otra configuracion. Se mantiene intacta."
}
if ($mode -eq "disable") { Disable-ScheduledTask -TaskName $name -TaskPath $root | Out-Null }
if ($mode -eq "test") {
  if ($task.State -ne "Ready") { throw "La tarea no esta disponible para ejecutar una prueba" }
  $last = (Get-ScheduledTaskInfo -TaskName $name -TaskPath $root).LastRunTime
  Start-ScheduledTask -TaskName $name -TaskPath $root
  $completed = $false
  for ($i=0; $i -lt 720; $i++) {
    Start-Sleep -Seconds 1
    $info = Get-ScheduledTaskInfo -TaskName $name -TaskPath $root
    if ($info.LastRunTime -gt $last -and (Get-ScheduledTask -TaskName $name -TaskPath $root).State -eq "Ready") {
      $completed = $true
      break
    }
  }
  if (!$completed -or $info.LastTaskResult -ne 0) { throw "La simulacion no se completo" }
}
Get-ScheduledTask -TaskName $name -TaskPath $root | Select-Object TaskName,State,
  @{Name="Mode";Expression={"plan"}},@{Name="Interval";Expression={$trigger.Repetition.Interval}},
  @{Name="MultipleInstances";Expression={$settings.MultipleInstances}},
  @{Name="RestartCount";Expression={$settings.RestartCount}},
  @{Name="RestartInterval";Expression={$settings.RestartInterval}} | Format-List
Get-ScheduledTaskInfo -TaskName $name -TaskPath $root | Select-Object LastRunTime,LastTaskResult,NextRunTime | Format-List
'
