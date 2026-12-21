#!/usr/bin/env bash
# Tarea local de Windows limitada a la cuenta interactiva, sin elevación.
set -euo pipefail
if (( $# > 1 )); then echo "Se admite una sola operación." >&2; exit 2; fi
cd "$(dirname "${BASH_SOURCE[0]}")/.."
[[ "$(git branch --show-current)" == agentes-tbcweb ]]
[[ "$(git remote get-url origin)" == https://github.com/Liquenson/tbcourcompany.git ]]
[[ "$(pwd -P)" == /home/liquenson/workspace/tbcourcompany ]]
operation="${1:-status}"
case "$operation" in
  status|install|test|disable|auto|plan) ;;
  *) echo 'Uso: windows-schedule.sh status|install|test|disable|auto|plan' >&2; exit 2 ;;
esac

windows_media_task() {
  # Las variables del bloque entre comillas simples se expanden en PowerShell.
  # shellcheck disable=SC2016
  powershell.exe -NoProfile -NonInteractive -Command "\$mode='$1';\$expected='${2:-}';"'
$ErrorActionPreference = "Stop"
$name = "TBC Our Company - Media Plan"
$exe = Join-Path $env:SystemRoot "System32\wsl.exe"
$root = "\"
$arguments = @{}
foreach ($runMode in @("plan","auto")) {
  $arguments[$runMode] = "--distribution Ubuntu-22.04 --cd /home/liquenson/workspace/tbcourcompany --exec bash -c `"test x`$(git branch --show-current) = xagentes-tbcweb && exec bash scripts/windows-media.sh $runMode`""
}

function Get-TbcSchedule {
  $task = Get-ScheduledTask -TaskName $name -TaskPath $root
  # La tarea puede mostrar el nombre corto. Comprobar el SID del XML.
  $raw = Export-ScheduledTask -TaskName $name -TaskPath $root
  [xml]$xml = $raw
  $trigger = $task.Triggers[0]
  $settings = $task.Settings
  if ($task.Actions.Count -ne 1 -or $task.Actions[0].Execute -ne $exe -or
      $task.Actions[0].WorkingDirectory -or $task.Principal.RunLevel -ne "Limited" -or
      $task.Principal.LogonType -ne "Interactive" -or
      $xml.Task.Principals.Principal.UserId -ne [Security.Principal.WindowsIdentity]::GetCurrent().User.Value -or
      $task.Triggers.Count -ne 1 -or $trigger.CimClass.CimClassName -ne "MSFT_TaskTimeTrigger" -or
      !$trigger.Enabled -or $trigger.EndBoundary -or $trigger.Repetition.Duration -or
      $trigger.Repetition.Interval -ne "PT15M" -or $settings.MultipleInstances -ne "IgnoreNew" -or
      !$settings.StartWhenAvailable -or $settings.ExecutionTimeLimit -ne "PT12M" -or
      $settings.RestartCount -ne 2 -or $settings.RestartInterval -ne "PT2M") {
    throw "La tarea existente tiene otra configuracion."
  }
  $current = $arguments.Keys | Where-Object { $arguments[$_] -ceq $task.Actions[0].Arguments }
  if (!$current) { throw "Accion no reconocida." }
  $encoding = [Text.Encoding]::Unicode
  [byte[]]$bytes = $encoding.GetPreamble() + $encoding.GetBytes($raw)
  return [pscustomobject]@{ Task=$task; Mode=$current; Xml=$bytes }
}

if ($mode -eq "install" -and !(Get-ScheduledTask -TaskPath $root | Where-Object { $_.TaskName -eq $name })) {
  $action = New-ScheduledTaskAction -Execute $exe -Argument $arguments.plan
  $trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(15) -RepetitionInterval (New-TimeSpan -Minutes 15)
  $settings = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Minutes 12) -RestartCount 2 -RestartInterval (New-TimeSpan -Minutes 2)
  $principal = New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive -RunLevel Limited
  Register-ScheduledTask -TaskName $name -TaskPath $root -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Description "TBC local media processing." | Out-Null
}
$schedule = Get-TbcSchedule
if ($mode -eq "snapshot") {
  [Convert]::ToBase64String($schedule.Xml)
  exit 0
}
if ($mode -in @("auto","plan") -and $schedule.Mode -ne $mode) {
  $sha = [Security.Cryptography.SHA256]::Create()
  $hash = [BitConverter]::ToString($sha.ComputeHash($schedule.Xml)).Replace("-","")
  if ($schedule.Task.State -ne "Ready" -or $hash -ne $expected) {
    throw "La tarea no esta disponible o cambio desde el respaldo."
  }
  $action = New-ScheduledTaskAction -Execute $exe -Argument $arguments[$mode]
  Set-ScheduledTask -TaskName $name -TaskPath $root -Action $action | Out-Null
  $schedule = Get-TbcSchedule
  if ($schedule.Mode -ne $mode) { throw "No se pudo confirmar la nueva accion." }
}
if ($mode -eq "disable") { Disable-ScheduledTask -TaskName $name -TaskPath $root | Out-Null }
if ($mode -eq "test") {
  if ($schedule.Mode -ne "plan") { throw "La prueba solo admite el modo plan" }
  if ($schedule.Task.State -ne "Ready") { throw "La tarea no esta disponible para ejecutar una prueba" }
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
  if (!$completed -or $info.LastTaskResult -ne 0) { throw "La tarea no se completo" }
}
Get-ScheduledTask -TaskName $name -TaskPath $root | Select-Object TaskName,State,
  @{Name="Mode";Expression={$schedule.Mode}},@{Name="Interval";Expression={$_.Triggers[0].Repetition.Interval}},
  @{Name="MultipleInstances";Expression={$_.Settings.MultipleInstances}},
  @{Name="RestartCount";Expression={$_.Settings.RestartCount}},
  @{Name="RestartInterval";Expression={$_.Settings.RestartInterval}} | Format-List
Get-ScheduledTaskInfo -TaskName $name -TaskPath $root | Select-Object LastRunTime,LastTaskResult,NextRunTime | Format-List
'
}

case "$operation" in
  auto|plan)
    # Conservar el XML original antes de cambiar únicamente la acción. El segundo
    # proceso vuelve a comprobar el SID y el SHA-256 para detectar cambios.
    exec 9< .
    flock -n -E 75 9
    umask 077
    reports=.tbc-media/reports
    [[ "$(realpath -e "$reports")" == "$(pwd -P)/$reports" ]]
    [[ -O .tbc-media && -O "$reports" && "$(stat -c %a .tbc-media)" == 700 ]]
    git check-ignore -q "$reports/windows-task.xml"
    snapshot=$(windows_media_task snapshot | tr -d '\r\n')
    [[ -n "$snapshot" ]]
    backup=$(mktemp "$reports/windows-task-XXXXXXXX.xml")
    printf '%s' "$snapshot" | base64 --decode > "$backup"
    hash=$(sha256sum "$backup")
    echo "Respaldo privado de la tarea en $backup"
    windows_media_task "$operation" "${hash%% *}"
    ;;
  *) windows_media_task "$operation" ;;
esac
